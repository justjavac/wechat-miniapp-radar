import type { HealthCheck } from "@/lib/health";
import { aiKeyName, describeAiProvider } from "@/lib/ai-config";

export type ProductionReadinessStatus = "ready" | "missing" | "optional";

export interface ProductionReadinessItem {
  id: string;
  title: string;
  status: ProductionReadinessStatus;
  detail: string;
  action: string;
  command?: string;
}

function item(input: ProductionReadinessItem): ProductionReadinessItem {
  return input;
}

export function buildProductionReadiness(health: HealthCheck): ProductionReadinessItem[] {
  const snapshotsReady =
    health.snapshots.aiSummaries.present &&
    health.snapshots.aiSummaries.count > 0 &&
    health.snapshots.radarScores.present &&
    health.snapshots.radarScores.count > 0 &&
    health.snapshots.weekly.present &&
    health.snapshots.weekly.historyCount > 0;

  return [
    item({
      id: "preview-approval",
      title: "Preview 人工确认",
      status: "optional",
      detail: "PR Preview 需要人工查看页面、交互和移动端表现后再合并到 main。",
      action: "确认 Preview 无误后，将 PR 标记 ready 并合并到 main，再等待生产环境部署完成。"
    }),
    item({
      id: "site-url",
      title: "站点 URL",
      status: health.integrations.siteUrl ? "ready" : "missing",
      detail: health.integrations.siteUrl ? "生产 canonical URL 已配置。" : "缺少 SITE_URL 或 NEXT_PUBLIC_SITE_URL。",
      action: "在生产环境变量中配置站点根地址（SITE_URL 或 NEXT_PUBLIC_SITE_URL）。",
      command: "npm run site-url:test"
    }),
    item({
      id: "database",
      title: "Postgres 主库",
      status: health.database.configured && health.database.connected ? "ready" : "missing",
      detail: health.database.configured
        ? health.database.connected
          ? "数据库已配置且连接正常。"
          : `数据库已配置但连接失败：${health.database.error ?? "unknown error"}`
        : "缺少 DATABASE_URL，当前只能使用静态 JSON 降级。",
      action: "创建 Neon 或 Supabase Postgres，配置 DATABASE_URL 后执行迁移和导入。",
      command: "npm run db:migrate && npm run db:import && EXPECT_DATABASE=1 npm run db:verify"
    }),
    item({
      id: "admin-token",
      title: "Admin 保护",
      status: health.integrations.adminToken ? "ready" : "missing",
      detail: health.integrations.adminToken ? "Admin Token 已配置。" : "缺少 ADMIN_TOKEN，生产后台不能放开访问。",
      action: "配置 ADMIN_TOKEN，并只通过受保护入口访问 /admin。",
      command: "npm run admin-api:test"
    }),
    item({
      id: "cron-secret",
      title: "Cron 保护",
      status: health.integrations.cronSecret ? "ready" : "missing",
      detail: health.integrations.cronSecret ? "Cron Secret 已配置。" : "缺少 CRON_SECRET，无法安全触发采集和周报任务。",
      action: "配置 CRON_SECRET，并用 dry-run 验证 /api/cron/enrich 和 /api/cron/weekly。",
      command: "VERIFY_CRON_SECRET=<CRON_SECRET> npm run deployment:verify -- <production-url>"
    }),
    item({
      id: "github-token",
      title: "GitHub 采集额度",
      status: health.integrations.github ? "ready" : "missing",
      detail: health.integrations.github ? "GitHub Token 已配置。" : "缺少 GITHUB_TOKEN，采集会受匿名额度限制。",
      action: "配置 GITHUB_TOKEN，用于每日 GitHub 信号采集。",
      command: "EXPECT_GITHUB=1 npm run integrations:verify"
    }),
    item({
      id: "redis",
      title: "Redis 缓存和任务锁",
      status: health.integrations.upstashRedis ? "ready" : "missing",
      detail: health.integrations.upstashRedis ? "Upstash Redis 已配置。" : "缺少 Upstash Redis，Advisor 缓存和 Cron 分布式锁只能降级。",
      action: "配置 UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN；单实例部署时也可留空，由内存兜底承担限流与缓存。",
      command: "EXPECT_UPSTASH_REDIS=1 npm run integrations:verify"
    }),
    item({
      id: "blob",
      title: "Blob 快照存储",
      status: health.integrations.blob ? "ready" : "missing",
      detail: health.integrations.blob
        ? "EdgeOne Blob 已配置。"
        : "未检测到 EdgeOne Blob 存储命名空间，周报、Doctor 和导出快照将回退到本地文件。",
      action: "在 EdgeOne 控制台为项目绑定 Blob 存储，或在环境变量中设置 EDGEONE_BLOB_STORE。",
      command: "EXPECT_BLOB=1 VERIFY_BLOB_WRITE=1 npm run integrations:verify"
    }),
    item({
      id: "snapshots",
      title: "静态降级快照",
      status: snapshotsReady ? "ready" : "missing",
      detail: snapshotsReady ? "资源、AI 摘要、评分和周报快照可用于降级展示。" : "缺少一个或多个静态快照。",
      action: "重新生成资源、AI 摘要、评分和周报快照。",
      command: "npm run generate && npm run ai:summarize -- --no-persist && npm run score -- --write && npm run weekly -- --write"
    }),
    item({
      id: "openai",
      title: "真实 AI",
      status: health.integrations.openai ? "ready" : "optional",
      detail: health.integrations.openai
        ? `${aiKeyName(health.integrations.ai.provider)} 已配置，Advisor 会通过 ${describeAiProvider(health.integrations.ai.provider)} 调用主模型 ${health.integrations.ai.model}，失败后尝试备用模型 ${health.integrations.ai.fallbackModel}。`
        : "真实 AI 暂未启用，Advisor 使用规则结果，可继续导出 prompt contract。",
      action: health.integrations.ai.provider === "xindu"
        ? "只在服务端设置 XINDU_API_KEY，并按密钥可用范围选择主模型和备用模型。模型输出校验失败时自动回退规则建议。"
        : "需要真实 AI 时，只在服务端配置 OPENAI_API_KEY。如使用 OpenRouter，同时配置 OPENAI_API_URL=https://openrouter.ai/api/v1、OPENAI_MODEL 和 OPENAI_FALLBACK_MODEL。模型输出必须通过本地资源和 evidence 校验，否则自动回退规则结果。",
      command: "EXPECT_OPENAI=1 npm run mvp:check -- <production-url>"
    })
  ];
}

export function summarizeProductionReadiness(items: ProductionReadinessItem[]) {
  return {
    ready: items.filter((item) => item.status === "ready").length,
    missing: items.filter((item) => item.status === "missing").length,
    optional: items.filter((item) => item.status === "optional").length,
    total: items.length
  };
}
