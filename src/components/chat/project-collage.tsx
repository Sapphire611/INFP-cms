import Image from "next/image";

const cards = [
  { style: "city", image: "shanghai-logo.svg", question: "你在上海有哪些工作经历？" },
  { style: "portrait", question: "你是谁？介绍一下你自己吧。" },
  { style: "code", image: "nodejs.svg", question: "你在项目中如何使用 TypeScript 和 Node.js？" },
  { style: "studio-project", question: "你是怎么开发 Sapphire Studio 的？" },
  { style: "study", image: "donghua.png", question: "你在东华大学读什么专业？" },
  { style: "big-pin", image: "pin-logo.svg", question: "你开发的大图钉如何按坐标定位和标注超大图中的目标区域？" },
];

export function ProjectCollage({ choose }: { choose: (q: string) => void }) {
  return (
    <div className="studio-collage">
      {cards.map(({ style, image, question }) => (
        <button
          key={style}
          type="button"
          className={"art-card " + style}
          onClick={() => choose(question)}
          aria-label={question}
          title={question}
        >
          {image ? (
            <Image src={"/studio/" + image} alt="" fill loading="eager" sizes="160px" className="object-contain" />
          ) : style === "portrait" ? (
            <span className="studio-avatar" aria-hidden />
          ) : (
            <span className="studio-bot" aria-hidden />
          )}
        </button>
      ))}
    </div>
  );
}
