import axios from "axios";

export const llm = axios.create({
  baseURL: "http://127.0.0.1:1234/v1",
  timeout: 600_000, // 10 min; generation runs at about 7 tokens/s
  headers: { "Content-Type": "application/json" },
});

const MODEL = "devansh-sampat-personal";

// local-ai-model/bench/chat.py (the web chat page) searches the web and reads the top pages before the model
// answers. llama-server on its own (the `llm` client above) has no web access.
const webChat = axios.create({ baseURL: "http://127.0.0.1:1236", timeout: 600_000 });

// queries: search queries to run as-is. Without them the model writes its own from the prompt, and the server drops
// any year before the current one from them.
export async function askWeb(prompt, { web = "always", think = false, queries } = {}) {
  // the reply is a server-sent event stream; the request ends when the answer is complete
  const { data } = await webChat.post("/api/chat", { message: prompt, web, think, queries }, { responseType: "text" });
  let answer = "";
  for (const line of data.split("\n")) {
    if (!line.startsWith("data: ")) continue;
    const ev = JSON.parse(line.slice(6));
    if (ev.type === "token") answer += ev.text;
    // the server took back the end of the text (an answer that didn't match its sources is rewritten, a garbled or
    // interrupted step is redone): drop it here too, or the old and new text end up joined
    else if (ev.type === "retract") answer = answer.slice(0, Math.max(0, answer.length - (Number(ev.n) || 0)));
    else if (ev.type === "search") console.log(`  searched: ${ev.query}${ev.engine ? ` (${ev.engine})` : ""}`);
    else if (ev.type === "error") throw new Error(ev.text);
  }
  return answer.replace(/\s*\[\d+\](?:\s*\[\d+\])*/g, "").trim(); // drop [1]-style citations
}

export async function ask(prompt, { system = "", think = false, maxTokens = 16384 } = {}) {
  const { data } = await llm.post("/chat/completions", {
    model: MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
    max_tokens: maxTokens,
    chat_template_kwargs: { enable_thinking: think },
  });
  return data.choices[0].message.content;
}
