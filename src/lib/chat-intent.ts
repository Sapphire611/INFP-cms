export type ChatTarget = "auto" | "author" | "assistant";

// “你真名叫啥”和“作者本人真实名字”都在问作者，不能把助手名当作答案。
export function authorNameQuestion(text: string) {
  const q = text
    .trim()
    .replaceAll("您", "你")
    .replace(/[\s，,。？！?!]/g, "");
  const name = q
    .replace(/^(请问|那|所以|想知道|我想知道|能告诉我|可以告诉我|能否告诉我)/, "")
    .replace(/^(你|作者|博主|站长|sapphire611)(本人)?的?/i, "");
  if (
    /^(真名|真实姓名|真实名字|本名|原名|姓名|全名|真实名称)(是|叫)?(什么|啥|谁|哪个)?(名字)?[呀呢啊吗嘛吧]*$/.test(
      name,
    ) ||
    /(?:your|author's) (?:real|full) name/i.test(text)
  )
    return "real";
  if (
    /^(?:请问)?(?:你|作者|博主|站长|sapphire611)(?:本人)?(?:的?名字(?:是什么|叫啥|叫什么)?|叫啥|叫什么|怎么称呼)(?:名字)?[呢呀啊]*$/i.test(
      q,
    ) ||
    /^(?:请问)?(?:怎么称呼你|如何称呼你|叫什么名字|叫啥名字)/.test(q)
  )
    return "display";
  return null;
}

// Only short, referential questions inherit the preceding topic.
export function followsTopic(text: string) {
  return /^(那|当时|后来|然后|还有呢|为什么呢|具体呢|详细说|展开|继续|这[个段些项]|它|其中|之前呢|再说说|用的什么|用了什么|负责什么|what about)/i.test(
    text.trim(),
  );
}

export function aboutAuthor(text: string, previous = "", target: ChatTarget = "auto"): boolean {
  if (target !== "auto") return target === "author";
  const q = text.trim().replaceAll("您", "你");
  if (authorNameQuestion(q)) return true;
  return matchesAuthorTopic(q, previous);
}

function matchesAuthorTopic(q: string, previous: string): boolean {
  if (
    /sapphire611|本站作者|网站作者|博主|站长|^作者|bigimgpin|大图钉|科络达|深视光拓|金桥信息|sapphire studio/i.test(q)
  )
    return true;
  if (
    /你是.{0,6}(模型|chatgpt|ai|机器人)|你的(模型|知识截止|系统提示)|你能做什么|你怎么看|你认为|你觉得|帮我|请问你能(?!介绍)|你(能不能|可以|能|会不会)?(写|帮|解释|生成|翻译|总结|分析|推荐|教我|介绍一下(?!你|自己))|^(?:请)?(写|翻译|帮|生成|解释|总结|分析)/i.test(
      q,
    )
  )
    return false;
  if (
    /^你[？?！!。]*$|你(是谁|叫什么|会哪些|会用|在做|是哪|从哪|就职|自己|本人|做过|在[哪做]|毕业|学过|读过|来自|喜欢|擅长|用过|工作|参加过|开发过|负责过|从事|会什么|有哪些|的)|介绍.{0,4}自己|个人(资料|简介|项目)|工作经历|教育背景|业余爱好|兴趣爱好|^简历|who are you|your (background|experience|projects|education|hobbies)|tell me about yourself/i.test(
      q,
    )
  )
    return true;
  if (
    /你.*(上班|就职|任职|项目|学历|上学|学校|技术栈|公司|实习|工作|经验|获奖|技能|专业|大学|家乡|多大|做什么|做了什么|职业|负责|哪儿|哪里|几岁|空闲|平时|爱好|证书|履历)/.test(
      q,
    )
  )
    return true;
  return Boolean(previous && followsTopic(q) && aboutAuthor(previous));
}

// Expand common paraphrases for the local keyword index.
export function authorQuery(question: string, previous: string) {
  if (authorNameQuestion(question)) return "真名 本名 真实姓名 真实名字 姓名";
  const q = (followsTopic(question) ? previous + " " : "") + question;
  if (/^你[？?！!。]*$|是谁|做什么的|介绍.{0,4}自己|叫什么|个人简介|who are you|about yourself/i.test(q))
    return q + " Sapphire611 个人介绍 全栈开发工程师 工作经历";
  if (/学历|学校|毕业|读书|大学|教育|专业|education/i.test(q)) return q + " 教育背景 本科 硕士";
  if (/工作经历|履历/.test(q)) return q + " 工作经历 上海 全栈工程师";
  if (/项目|作品|projects/i.test(q)) return q + " 项目";
  if (/工作|在哪上班|职业|履历|公司|经验|experience/i.test(q)) return q + " 工作经历 公司 工程师";
  return q;
}
