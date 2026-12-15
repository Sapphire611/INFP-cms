import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { verify } from "jsonwebtoken";

import type { JWTPayload } from "@/lib/jwt";

import styles from "./landing.module.css";
import ParticleCore from "./particle-core";

async function getAuthPayload(): Promise<JWTPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth-token")?.value;
    if (!token) return null;
    return verify(token, process.env.JWT_SECRET ?? "") as JWTPayload;
  } catch {
    return null;
  }
}

export default async function LandingPage() {
  const payload = await getAuthPayload();

  if (payload) {
    redirect("/chat");
  }

  return (
    <div className={styles.landing}>
      <header>
        <Link href="/" className={styles.brand}>
          <span className={styles.avatar} />
          Sapphire
        </Link>
        <nav>
          <Link href="/cms/login">管理员</Link>
          <Link href="/login" className={styles.login}>
            登录
          </Link>
        </nav>
      </header>
      <main>
        <div className={styles.scene} aria-hidden="true">
          <ParticleCore />
        </div>
        <h1>
          Sapphire <span>Studio</span>
        </h1>
        <p>
          你好，我是 Sapphire611。
          <br className={styles.break} />
          欢迎来到我的 AI 工作站。
        </p>
        <Link className={styles.start} href="/chat">
          开始对话
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </Link>
        <small>访客可了解我的经历和项目，登录后可使用 AI 助手</small>
      </main>
      <footer>© {new Date().getFullYear()} Sapphire Studio</footer>
    </div>
  );
}
