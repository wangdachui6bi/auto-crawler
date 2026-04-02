import { Codex } from "@openai/codex-sdk";

const codex = new Codex();
const thread = codex.startThread();
const result = await thread.run(
  "写一个 hello world，就放在我这个目录，用js语法"
);

console.log(result);