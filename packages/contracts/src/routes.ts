import type { z } from "zod";
import { AdminRoleChangeRequestSchema, AdminRoleChangeResponseSchema, AdminUserListQuerySchema, AdminUserListResponseSchema } from "./admin";
import { AlgorithmDetailResponseSchema, AlgorithmDraftResponseSchema, DraftAlgorithmRequestSchema, AlgorithmExecutionResponseSchema, AlgorithmLangQuerySchema, AlgorithmListQuerySchema, AlgorithmListResponseSchema, CreateAlgorithmRequestSchema, UpdateAlgorithmRequestSchema } from "./algorithms";
import { AnalysisQuotaResponseSchema, AnalysisHistoryQuerySchema, AnalysisHistoryResponseSchema, AnalysisRecordResponseSchema, CreateAnalysisRequestSchema, SharedAnalysisResponseSchema, ShareUrlResponseSchema } from "./analysis";
import { AuthStartQuerySchema, MeResponseSchema, RefreshResponseSchema } from "./auth";
import { CategoryListResponseSchema, CategorySchema, CreateCategoryRequestSchema, UpdateCategoryRequestSchema } from "./categories";
import { IdParamsSchema, ShareIdParamsSchema, SlugParamsSchema } from "./common";
import { CreateShareRequestSchema, PublicShareResponseSchema, ShareListQuerySchema, ShareListResponseSchema, ShareSchema } from "./shares";
import { CreateExplainSessionRequestSchema, ExplainMessageListQuerySchema, ExplainMessageListResponseSchema, ExplainSessionDetailSchema, ExplainSessionListQuerySchema, ExplainSessionListResponseSchema, ExplainSessionSummarySchema, SendMessageRequestSchema, SendMessageResponseSchema, SharedExplainSessionResponseSchema, UpdateExplainSessionRequestSchema, SummarizeExplainSessionResponseSchema } from "./explain";
import { HealthResponseSchema, ReadyResponseSchema } from "./health";
import { CapabilitiesResponseSchema } from "./capabilities";
import { SaveWorkspaceDraftRequestSchema, SaveWorkspaceDraftResponseSchema, WorkspaceDraftResponseSchema } from "./drafts";
import { DeviceSessionListResponseSchema, UpdateProfileRequestSchema } from "./users";
import { SearchQuerySchema, SearchResponseSchema } from "./search";
import { PathDetailSchema, PathListResponseSchema } from "./paths";
import { GenerateForgeRequestSchema, GenerateForgeResponseSchema } from "./forge";
import { CreateVisualizationRequestSchema, GenerateVisualizationRequestSchema, GenerateVisualizationResponseSchema, UpdateVisualizationRequestSchema, ValidateScriptRequestSchema, ValidateScriptResponseSchema, VisualizationListQuerySchema, VisualizationListResponseSchema, VisualizationSchema } from "./visualizations";

export type HttpMethod = "get" | "post" | "patch" | "delete";
export type AuthLevel = "none" | "optional" | "user" | "admin";
/** "empty" = no JSON body (204 or a redirect). */
export type RouteResponse = z.ZodType | "empty";

export interface RouteDef {
  readonly id: string;
  readonly method: HttpMethod;
  /** OpenAPI style: /api/analysis/{id} (Express: /api/analysis/:id). */
  readonly path: string;
  readonly summary: string;
  readonly tag: string;
  readonly auth: AuthLevel;
  readonly csrf: boolean;
  readonly rateLimit?: "general" | "ai";
  readonly params?: z.ZodType;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  readonly responses: Readonly<Record<number, RouteResponse>>;
  readonly notes?: string;
}

/** Every endpoint the API serves today. A test fails when this table and the Express routers disagree. */
export const routes: readonly RouteDef[] = [
  { id: "health", method: "get", path: "/health", summary: "Liveness", tag: "Health", auth: "none", csrf: false, responses: { 200: HealthResponseSchema } },
  { id: "ready", method: "get", path: "/ready", summary: "Readiness (database and Redis)", tag: "Health", auth: "none", csrf: false, responses: { 200: ReadyResponseSchema, 503: ReadyResponseSchema } },

  { id: "authGoogleStart", method: "get", path: "/api/auth/google/start", summary: "Start Google sign-in (redirect)", tag: "Auth", auth: "none", csrf: false, query: AuthStartQuerySchema, responses: { 302: "empty" } },
  { id: "authGoogleCallback", method: "get", path: "/api/auth/google/callback", summary: "Google OAuth callback (redirect to the web app)", tag: "Auth", auth: "none", csrf: false, responses: { 302: "empty" } },
  { id: "authMe", method: "get", path: "/api/auth/me", summary: "Current user", tag: "Auth", auth: "user", csrf: false, responses: { 200: MeResponseSchema } },
  { id: "authRefresh", method: "post", path: "/api/auth/refresh", summary: "Rotate the session cookies", tag: "Auth", auth: "none", csrf: false, responses: { 200: RefreshResponseSchema } },
  { id: "authLogout", method: "post", path: "/api/auth/logout", summary: "Sign out this device", tag: "Auth", auth: "none", csrf: true, responses: { 204: "empty" } },
  { id: "authLogoutAll", method: "post", path: "/api/auth/logout-all", summary: "Sign out every device", tag: "Auth", auth: "user", csrf: true, responses: { 204: "empty" } },

  { id: "algorithmsList", method: "get", path: "/api/algorithms", summary: "List algorithms", tag: "Algorithms", auth: "optional", csrf: false, rateLimit: "general", query: AlgorithmListQuerySchema, responses: { 200: AlgorithmListResponseSchema } },
  { id: "algorithmsBySlug", method: "get", path: "/api/algorithms/slug/{slug}", summary: "Algorithm by slug", tag: "Algorithms", auth: "optional", csrf: false, rateLimit: "general", params: SlugParamsSchema, query: AlgorithmLangQuerySchema, responses: { 200: AlgorithmDetailResponseSchema } },
  { id: "algorithmsVisualize", method: "get", path: "/api/algorithms/id/{id}/visualize", summary: "Visualizer script of an algorithm", tag: "Algorithms", auth: "optional", csrf: false, rateLimit: "general", params: IdParamsSchema, responses: { 200: AlgorithmExecutionResponseSchema } },
  { id: "algorithmsById", method: "get", path: "/api/algorithms/id/{id}", summary: "Algorithm by id", tag: "Algorithms", auth: "optional", csrf: false, rateLimit: "general", params: IdParamsSchema, query: AlgorithmLangQuerySchema, responses: { 200: AlgorithmDetailResponseSchema } },
  { id: "algorithmsCreate", method: "post", path: "/api/algorithms", summary: "Create an algorithm", tag: "Algorithms", auth: "admin", csrf: true, rateLimit: "general", body: CreateAlgorithmRequestSchema, responses: { 201: AlgorithmDetailResponseSchema } },
  { id: "algorithmsUpdate", method: "patch", path: "/api/algorithms/id/{id}", summary: "Update an algorithm", tag: "Algorithms", auth: "admin", csrf: true, rateLimit: "general", params: IdParamsSchema, body: UpdateAlgorithmRequestSchema, responses: { 200: AlgorithmDetailResponseSchema } },
  { id: "algorithmsDelete", method: "delete", path: "/api/algorithms/id/{id}", summary: "Delete an algorithm", tag: "Algorithms", auth: "admin", csrf: true, rateLimit: "general", params: IdParamsSchema, responses: { 204: "empty" } },

  { id: "categoriesList", method: "get", path: "/api/categories", summary: "List categories", tag: "Categories", auth: "none", csrf: false, responses: { 200: CategoryListResponseSchema } },
  { id: "categoriesGet", method: "get", path: "/api/categories/{id}", summary: "Category by id", tag: "Categories", auth: "none", csrf: false, params: IdParamsSchema, responses: { 200: CategorySchema } },
  { id: "categoriesCreate", method: "post", path: "/api/categories", summary: "Create a category", tag: "Categories", auth: "admin", csrf: true, body: CreateCategoryRequestSchema, responses: { 201: CategorySchema } },
  { id: "categoriesUpdate", method: "patch", path: "/api/categories/{id}", summary: "Update a category", tag: "Categories", auth: "admin", csrf: true, params: IdParamsSchema, body: UpdateCategoryRequestSchema, responses: { 200: CategorySchema } },
  { id: "categoriesDelete", method: "delete", path: "/api/categories/{id}", summary: "Delete a category", tag: "Categories", auth: "admin", csrf: true, params: IdParamsSchema, responses: { 204: "empty" } },

  { id: "analysisList", method: "get", path: "/api/analysis", summary: "Analysis history (cursor pagination)", tag: "Analysis", auth: "user", csrf: false, rateLimit: "general", query: AnalysisHistoryQuerySchema, responses: { 200: AnalysisHistoryResponseSchema } },
  { id: "analysisGet", method: "get", path: "/api/analysis/{id}", summary: "One analysis", tag: "Analysis", auth: "user", csrf: false, rateLimit: "general", params: IdParamsSchema, responses: { 200: AnalysisRecordResponseSchema } },
  { id: "analysisCreate", method: "post", path: "/api/analysis", summary: "Analyze code", tag: "Analysis", auth: "user", csrf: true, rateLimit: "ai", body: CreateAnalysisRequestSchema, responses: { 201: AnalysisRecordResponseSchema } },
  { id: "analysisShare", method: "post", path: "/api/analysis/{id}/share", summary: "Make an analysis public", tag: "Analysis", auth: "user", csrf: true, rateLimit: "general", params: IdParamsSchema, responses: { 200: ShareUrlResponseSchema } },

  { id: "analysisQuota", method: "get", path: "/api/analysis/quota", summary: "My remaining analysis quota (per minute and per day)", tag: "Analysis", auth: "user", csrf: false, rateLimit: "general", responses: { 200: AnalysisQuotaResponseSchema } },
  { id: "analysisDelete", method: "delete", path: "/api/analysis/{id}", summary: "Delete one analysis", tag: "Analysis", auth: "user", csrf: true, rateLimit: "general", params: IdParamsSchema, responses: { 204: "empty" } },

  { id: "explainSessionsList", method: "get", path: "/api/explain-sessions", summary: "List chat sessions (cursor pagination)", tag: "Explain", auth: "user", csrf: false, query: ExplainSessionListQuerySchema, responses: { 200: ExplainSessionListResponseSchema } },
  { id: "explainSessionsCreate", method: "post", path: "/api/explain-sessions", summary: "Create a chat session", tag: "Explain", auth: "user", csrf: true, body: CreateExplainSessionRequestSchema, responses: { 201: ExplainSessionDetailSchema } },
  { id: "explainSessionsGet", method: "get", path: "/api/explain-sessions/{id}", summary: "One chat session", tag: "Explain", auth: "user", csrf: false, params: IdParamsSchema, responses: { 200: ExplainSessionDetailSchema } },
  { id: "explainSessionsRename", method: "patch", path: "/api/explain-sessions/{id}", summary: "Rename a chat session", tag: "Explain", auth: "user", csrf: true, params: IdParamsSchema, body: UpdateExplainSessionRequestSchema, responses: { 200: ExplainSessionSummarySchema } },
  { id: "explainMessagesList", method: "get", path: "/api/explain-sessions/{id}/messages", summary: "Messages of a chat session (cursor = last seq seen)", tag: "Explain", auth: "user", csrf: false, params: IdParamsSchema, query: ExplainMessageListQuerySchema, responses: { 200: ExplainMessageListResponseSchema } },
  { id: "explainSessionsDelete", method: "delete", path: "/api/explain-sessions/{id}", summary: "Delete a chat session", tag: "Explain", auth: "user", csrf: true, params: IdParamsSchema, responses: { 204: "empty" } },
  { id: "explainSessionsMessage", method: "post", path: "/api/explain-sessions/{id}/messages", summary: "Send a message", tag: "Explain", auth: "user", csrf: true, rateLimit: "ai", params: IdParamsSchema, body: SendMessageRequestSchema, responses: { 201: SendMessageResponseSchema } },
  { id: "explainSessionsMessageStream", method: "post", path: "/api/explain-sessions/{id}/messages/stream", summary: "Send a message and stream the answer (Server-Sent Events)", tag: "Explain", auth: "user", csrf: true, rateLimit: "ai", params: IdParamsSchema, body: SendMessageRequestSchema, responses: { 200: "empty" }, notes: "Answers with text/event-stream. Events: delta { text }, done (the SendMessageResponse body) and error (the ErrorResponse body). Problems found before the first byte (validation, 404, 409 CONTEXT_LIMIT_EXCEEDED, 429 quota) are normal JSON error responses. The exchange is saved only when the stream completes." },
  { id: "explainSessionsSummarize", method: "post", path: "/api/explain-sessions/{id}/summarize", summary: "Summarize the chat so far", tag: "Explain", auth: "user", csrf: true, rateLimit: "ai", params: IdParamsSchema, responses: { 200: SummarizeExplainSessionResponseSchema }, notes: "Uses the assistant (session) quota. Later answers use the summary plus the messages after summaryUptoSeq." },
  { id: "explainSessionsShare", method: "post", path: "/api/explain-sessions/{id}/share", summary: "Make a chat session public", tag: "Explain", auth: "user", csrf: true, params: IdParamsSchema, responses: { 200: ShareUrlResponseSchema } },

  { id: "shareResolve", method: "get", path: "/api/share/{shareId}", summary: "Resolve a public share: { type, data, creator }", tag: "Share", auth: "none", csrf: false, rateLimit: "general", params: ShareIdParamsSchema, responses: { 200: PublicShareResponseSchema }, notes: "Revoked, expired and unknown ids are all 404. Sent with Cache-Control: public, no-cache." },
  { id: "shareAnalysis", method: "get", path: "/api/share/analysis/{shareId}", summary: "Public analysis (alias of /api/share/{shareId}, data only)", tag: "Share", auth: "none", csrf: false, rateLimit: "general", params: ShareIdParamsSchema, responses: { 200: SharedAnalysisResponseSchema }, notes: "Deprecated alias." },
  { id: "shareExplain", method: "get", path: "/api/share/explain/{shareId}", summary: "Public chat (alias of /api/share/{shareId}, data only)", tag: "Share", auth: "none", csrf: false, rateLimit: "general", params: ShareIdParamsSchema, responses: { 200: SharedExplainSessionResponseSchema }, notes: "Deprecated alias." },

  { id: "sharesList", method: "get", path: "/api/shares", summary: "Active share of one of my items (?target=<type>:<id>)", tag: "Share", auth: "user", csrf: false, rateLimit: "general", query: ShareListQuerySchema, responses: { 200: ShareListResponseSchema } },
  { id: "sharesCreate", method: "post", path: "/api/shares", summary: "Create a share link (idempotent)", tag: "Share", auth: "user", csrf: true, rateLimit: "general", body: CreateShareRequestSchema, responses: { 200: ShareSchema } },
  { id: "sharesRevoke", method: "delete", path: "/api/shares/{shareId}", summary: "Revoke a share link (idempotent)", tag: "Share", auth: "user", csrf: true, rateLimit: "general", params: ShareIdParamsSchema, responses: { 204: "empty" } },

  { id: "adminUsers", method: "get", path: "/api/admin/users", summary: "List users (cursor pagination)", tag: "Admin", auth: "admin", csrf: false, query: AdminUserListQuerySchema, responses: { 200: AdminUserListResponseSchema } },
  { id: "adminUpgrade", method: "post", path: "/api/admin/upgrade-user", summary: "Promote a user to ADMIN", tag: "Admin", auth: "admin", csrf: true, body: AdminRoleChangeRequestSchema, responses: { 200: AdminRoleChangeResponseSchema } },
  { id: "adminDowngrade", method: "post", path: "/api/admin/downgrade-user", summary: "Demote a user to USER", tag: "Admin", auth: "admin", csrf: true, body: AdminRoleChangeRequestSchema, responses: { 200: AdminRoleChangeResponseSchema } },
  // R9-MANAGED
  { id: "adminAlgorithmsDraft", method: "post", path: "/api/admin/algorithms/draft", summary: "Draft an algorithm with AI for human review (never saved or published)", tag: "Admin", auth: "admin", csrf: true, body: DraftAlgorithmRequestSchema, responses: { 200: AlgorithmDraftResponseSchema }, notes: "Uses the visualize quota pool; the reservation is released when the draft fails. The draft passes the same checks as publishing (strict script, ForgeCode static check, valid slugs). The admin reviews it, then creates and publishes it through the normal endpoints." },

  { id: "authSessions", method: "get", path: "/api/auth/sessions", summary: "Devices signed in to this account", tag: "Auth", auth: "user", csrf: false, responses: { 200: DeviceSessionListResponseSchema } },
  { id: "authSessionRevoke", method: "delete", path: "/api/auth/sessions/{id}", summary: "Sign out one device", tag: "Auth", auth: "user", csrf: true, params: IdParamsSchema, responses: { 204: "empty" } },

  { id: "usersUpdateMe", method: "patch", path: "/api/users/me", summary: "Update my name and username", tag: "Users", auth: "user", csrf: true, rateLimit: "general", body: UpdateProfileRequestSchema, responses: { 200: MeResponseSchema } },
  { id: "usersDeleteMe", method: "delete", path: "/api/users/me", summary: "Delete my account and everything it owns", tag: "Users", auth: "user", csrf: true, rateLimit: "general", responses: { 204: "empty" } },

  { id: "visualizationsList", method: "get", path: "/api/visualizations", summary: "List my saved visualizations (cursor pagination)", tag: "Visualizations", auth: "user", csrf: false, rateLimit: "general", query: VisualizationListQuerySchema, responses: { 200: VisualizationListResponseSchema } },
  { id: "visualizationsValidate", method: "post", path: "/api/visualizations/validate", summary: "Compile a script on the server and return diagnostics", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "general", body: ValidateScriptRequestSchema, responses: { 200: ValidateScriptResponseSchema } },
  { id: "visualizationsGenerate", method: "post", path: "/api/visualizations/generate", summary: "Turn code into a visualizer script with AI", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "ai", body: GenerateVisualizationRequestSchema, responses: { 200: GenerateVisualizationResponseSchema }, notes: "Uses the dedicated visualize quota pool, separate from analysis. Repeating the same code is served from cache and uses no quota. warnings is the number of operations the compiler rejected in the returned script (0 means a clean script)." },
  { id: "visualizationsGenerateForge", method: "post", path: "/api/visualizations/generate-forge", summary: "Turn code into ForgeCode, an input specification and default inputs with AI", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "ai", body: GenerateForgeRequestSchema, responses: { 200: GenerateForgeResponseSchema }, notes: "Uses the visualize quota pool. Repeating the same code is served from cache and uses no quota. The browser runs the returned forgeCode in its sandbox to record the visualization." },
  { id: "visualizationsCreate", method: "post", path: "/api/visualizations", summary: "Save a visualization (the script must compile without errors)", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "general", body: CreateVisualizationRequestSchema, responses: { 201: VisualizationSchema } },
  { id: "visualizationsGet", method: "get", path: "/api/visualizations/{id}", summary: "One of my visualizations", tag: "Visualizations", auth: "user", csrf: false, rateLimit: "general", params: IdParamsSchema, responses: { 200: VisualizationSchema } },
  { id: "visualizationsUpdate", method: "patch", path: "/api/visualizations/{id}", summary: "Update one of my visualizations", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "general", params: IdParamsSchema, body: UpdateVisualizationRequestSchema, responses: { 200: VisualizationSchema } },
  { id: "visualizationsDelete", method: "delete", path: "/api/visualizations/{id}", summary: "Delete one of my visualizations", tag: "Visualizations", auth: "user", csrf: true, rateLimit: "general", params: IdParamsSchema, responses: { 204: "empty" } },

  { id: "pathsList", method: "get", path: "/api/paths", summary: "List published learning paths", tag: "Paths", auth: "none", csrf: false, rateLimit: "general", responses: { 200: PathListResponseSchema }, notes: "Only published paths, and only their published algorithms." },
  { id: "pathsBySlug", method: "get", path: "/api/paths/{slug}", summary: "One published learning path with its algorithms in order", tag: "Paths", auth: "none", csrf: false, rateLimit: "general", params: SlugParamsSchema, responses: { 200: PathDetailSchema } },
  { id: "search", method: "get", path: "/api/search", summary: "Search published algorithms (and my saved visualizations when signed in)", tag: "Search", auth: "optional", csrf: false, rateLimit: "general", query: SearchQuerySchema, responses: { 200: SearchResponseSchema } },
  { id: "draftsGet", method: "get", path: "/api/drafts/workspace", summary: "My autosaved editor draft", tag: "Drafts", auth: "user", csrf: false, rateLimit: "general", responses: { 200: WorkspaceDraftResponseSchema } },
  { id: "draftsSave", method: "patch", path: "/api/drafts/workspace", summary: "Save my editor draft (kept only when newer than the stored one)", tag: "Drafts", auth: "user", csrf: true, rateLimit: "general", body: SaveWorkspaceDraftRequestSchema, responses: { 200: SaveWorkspaceDraftResponseSchema } },
  { id: "metaCapabilities", method: "get", path: "/api/meta/capabilities", summary: "What this server can do, and its size limits", tag: "Meta", auth: "none", csrf: false, responses: { 200: CapabilitiesResponseSchema } },
];

export const toExpressPath = (path: string): string => path.replace(/\{(\w+)\}/g, ":$1");

// R10-MANAGED: paths routes.
