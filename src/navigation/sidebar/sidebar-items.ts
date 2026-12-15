import {
  type LucideIcon,
  Users,
  LayoutDashboard,
  UsersRound,
  ShieldCheck,
  MessageSquare,
  KeyRound,
  Library,
} from "lucide-react";

export interface NavSubItem {
  title: string;
  url: string;
  icon?: LucideIcon;
  comingSoon?: boolean;
  newTab?: boolean;
  isNew?: boolean;
}

export interface NavMainItem {
  title: string;
  url: string;
  icon?: LucideIcon;
  subItems?: NavSubItem[];
  comingSoon?: boolean;
  newTab?: boolean;
  isNew?: boolean;
  /** 只对超级管理员显示（对应 SUPER_ADMIN_ONLY_ROUTES） */
  superAdminOnly?: boolean;
}

export interface NavGroup {
  id: number;
  label?: string;
  items: NavMainItem[];
}

export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "cms",
    items: [
      {
        title: "数据概览",
        url: "/cms/dashboard",
        icon: LayoutDashboard,
      },
      {
        title: "用户管理",
        url: "/cms/users",
        icon: Users,
      },
      {
        title: "微信用户",
        url: "/cms/wechat-users",
        icon: UsersRound,
      },
      {
        title: "权限管理",
        url: "/cms/roles",
        icon: ShieldCheck,
      },
      {
        title: "模型管理",
        url: "/cms/models",
        icon: KeyRound,
        superAdminOnly: true,
      },
      {
        title: "个人知识库",
        url: "/cms/knowledge",
        icon: Library,
        superAdminOnly: true,
      },
      {
        title: "AI 对话",
        url: "/chat",
        icon: MessageSquare,
      },
    ],
  },
];
