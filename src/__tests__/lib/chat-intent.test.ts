import { aboutAuthor, authorQuery } from "../../lib/chat-intent";

test.each([
  "你是谁",
  "你真名叫啥？",
  "你叫啥",
  "作者本人真实名字",
  "那真名呢？",
  "请问您的真实姓名是什么？",
  "怎么称呼你？",
  "请介绍一下你自己",
  "你的工作经历是什么",
  "你在哪上班",
  "你做过什么项目",
  "Sapphire611 在哪里读书",
  "作者有什么作品",
  "你在科络达负责什么",
  "你",
])("author: %s", (q) => expect(aboutAuthor(q)).toBe(true));
test.each([
  "你能帮我写代码吗",
  "帮我写一个姓名校验函数",
  "什么是实名认证？",
  "你是哪个大模型",
  "帮我写一份个人简介",
  "你觉得我的项目如何",
  "如何实现 SSE",
  "解释一下你的模型",
  "你可以写一段排序吗",
])("assistant: %s", (q) => expect(aboutAuthor(q)).toBe(false));
test("short follow-up uses author topic and manual selection overrides inference", () => {
  expect(aboutAuthor("那用了什么技术？", "你的个人项目有哪些")).toBe(true);
  expect(aboutAuthor("那用了什么技术？", "解释一下排序")).toBe(false);
  expect(aboutAuthor("你是谁", "", "assistant")).toBe(false);
  expect(aboutAuthor("Flutter", "", "author")).toBe(true);
  expect(authorQuery("你是谁", "")).toContain("个人介绍");
});
