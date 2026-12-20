import { cookies } from "next/headers";

import { verifyAuth } from "@/lib/jwt";
import { ChatProvider } from "@/stores/chat";
import { firstAccessibleRoute } from "@/types/permission";

import { ChatHeader } from "./_components/chat-header";
import "./studio.css";

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  // 服务端算好「切换到 CMS」该跳哪：JWT 是验签过的，且首屏就能带上，
  // 不用等客户端挂载后读 cookie 再补按钮。
  const defaultOcean = !(await cookies()).has("theme_mode");
  const auth = await verifyAuth();
  const cmsHref = auth
    ? firstAccessibleRoute((key) => auth.userType === "admin" || (auth.permissions ?? []).includes(key))
    : null;

  return (
    <ChatProvider guest={!auth}>
      <ChatHeader defaultOcean={defaultOcean} guest={!auth} cmsHref={cmsHref}>
        {children}
      </ChatHeader>
    </ChatProvider>
  );
}
