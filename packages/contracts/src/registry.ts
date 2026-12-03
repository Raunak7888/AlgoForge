import type { z } from "zod";
import { AdminRoleChangeRequestSchema, AdminRoleChangeResponseSchema, AdminUserListResponseSchema, AdminUserSchema } from "./admin";
import { AlgorithmContentSchema, AlgorithmDetailResponseSchema, AlgorithmDraftResponseSchema, DraftAlgorithmRequestSchema, AlgorithmExecutionResponseSchema, AlgorithmListResponseSchema, AlgorithmSummarySchema, CreateAlgorithmRequestSchema, UpdateAlgorithmRequestSchema } from "./algorithms";
import { AnalysisQuotaResponseSchema, AnalysisHistoryItemSchema, AnalysisHistoryResponseSchema, AnalysisRecordResponseSchema, AnalysisResultSchema, CreateAnalysisRequestSchema, SharedAnalysisResponseSchema, ShareUrlResponseSchema } from "./analysis";
import { AuthUserSchema, MeResponseSchema } from "./auth";
import { CapabilitiesResponseSchema } from "./capabilities";
import { SaveWorkspaceDraftRequestSchema, SaveWorkspaceDraftResponseSchema, WorkspaceDraftResponseSchema } from "./drafts";
import { CategoryListResponseSchema, CategorySchema, CreateCategoryRequestSchema, UpdateCategoryRequestSchema } from "./categories";
import { PageMetaSchema } from "./common";
import { ErrorResponseSchema } from "./errors";
import { CreateExplainSessionRequestSchema, ExplainContextSchema, ExplainMessageListResponseSchema, ExplainSessionDetailSchema, ExplainSessionListResponseSchema, ExplainSessionSummarySchema, SendMessageRequestSchema, SendMessageResponseSchema, SessionMessageSchema, SharedExplainSessionResponseSchema, UpdateExplainSessionRequestSchema, SummarizeExplainSessionResponseSchema } from "./explain";
import { HealthResponseSchema, ReadyResponseSchema } from "./health";
import { CreateShareRequestSchema, PublicShareResponseSchema, ShareListResponseSchema, ShareSchema } from "./shares";
import { DeviceSessionListResponseSchema, DeviceSessionSchema, SafeUserSchema, UpdateProfileRequestSchema } from "./users";
import { CreateVisualizationRequestSchema, UpdateVisualizationRequestSchema, ValidateScriptRequestSchema, ValidateScriptResponseSchema, VisualizationSchema } from "./visualizations";
import { ForgeInputFieldSchema, ForgeInputSpecSchema, GenerateForgeRequestSchema, GenerateForgeResponseSchema } from "./forge";
import { PathDetailSchema, PathListResponseSchema, PathSummarySchema } from "./paths";

/** Named schemas published under components.schemas. A name ending in "Request" is documented by its input shape. */
export const SCHEMA_REGISTRY = {
  ErrorResponse: ErrorResponseSchema,
  PageMeta: PageMetaSchema,
  AuthUser: AuthUserSchema,
  MeResponse: MeResponseSchema,
  SafeUser: SafeUserSchema,
  UpdateProfileRequest: UpdateProfileRequestSchema,
  DeviceSession: DeviceSessionSchema,
  DeviceSessionListResponse: DeviceSessionListResponseSchema,
  AlgorithmSummary: AlgorithmSummarySchema,
  AlgorithmDetailResponse: AlgorithmDetailResponseSchema,
  AlgorithmListResponse: AlgorithmListResponseSchema,
  AlgorithmExecutionResponse: AlgorithmExecutionResponseSchema,
  CreateAlgorithmRequest: CreateAlgorithmRequestSchema,
  UpdateAlgorithmRequest: UpdateAlgorithmRequestSchema,
  // R9-MANAGED
  AlgorithmContent: AlgorithmContentSchema,
  DraftAlgorithmRequest: DraftAlgorithmRequestSchema,
  AlgorithmDraftResponse: AlgorithmDraftResponseSchema,
  Category: CategorySchema,
  CategoryListResponse: CategoryListResponseSchema,
  CreateCategoryRequest: CreateCategoryRequestSchema,
  UpdateCategoryRequest: UpdateCategoryRequestSchema,
  AnalysisResult: AnalysisResultSchema,
  CreateAnalysisRequest: CreateAnalysisRequestSchema,
  AnalysisRecordResponse: AnalysisRecordResponseSchema,
  AnalysisHistoryItem: AnalysisHistoryItemSchema,
  AnalysisHistoryResponse: AnalysisHistoryResponseSchema,
  SharedAnalysisResponse: SharedAnalysisResponseSchema,
  ShareUrlResponse: ShareUrlResponseSchema,
  AnalysisQuotaResponse: AnalysisQuotaResponseSchema,
  SessionMessage: SessionMessageSchema,
  ExplainSessionSummary: ExplainSessionSummarySchema,
  ExplainSessionDetail: ExplainSessionDetailSchema,
  ExplainSessionListResponse: ExplainSessionListResponseSchema,
  CreateExplainSessionRequest: CreateExplainSessionRequestSchema,
  SendMessageRequest: SendMessageRequestSchema,
  SendMessageResponse: SendMessageResponseSchema,
  SharedExplainSessionResponse: SharedExplainSessionResponseSchema,
  ExplainContext: ExplainContextSchema,
  UpdateExplainSessionRequest: UpdateExplainSessionRequestSchema,
  SummarizeExplainSessionResponse: SummarizeExplainSessionResponseSchema,
  ExplainMessageListResponse: ExplainMessageListResponseSchema,
  Visualization: VisualizationSchema,
  CreateVisualizationRequest: CreateVisualizationRequestSchema,
  UpdateVisualizationRequest: UpdateVisualizationRequestSchema,
  ValidateScriptRequest: ValidateScriptRequestSchema,
  ValidateScriptResponse: ValidateScriptResponseSchema,
  ForgeInputField: ForgeInputFieldSchema,
  ForgeInputSpec: ForgeInputSpecSchema,
  GenerateForgeRequest: GenerateForgeRequestSchema,
  GenerateForgeResponse: GenerateForgeResponseSchema,
  Share: ShareSchema,
  ShareListResponse: ShareListResponseSchema,
  CreateShareRequest: CreateShareRequestSchema,
  PublicShareResponse: PublicShareResponseSchema,
  CapabilitiesResponse: CapabilitiesResponseSchema,
  WorkspaceDraftResponse: WorkspaceDraftResponseSchema,
  SaveWorkspaceDraftRequest: SaveWorkspaceDraftRequestSchema,
  SaveWorkspaceDraftResponse: SaveWorkspaceDraftResponseSchema,
  AdminUser: AdminUserSchema,
  AdminUserListResponse: AdminUserListResponseSchema,
  AdminRoleChangeRequest: AdminRoleChangeRequestSchema,
  AdminRoleChangeResponse: AdminRoleChangeResponseSchema,
  HealthResponse: HealthResponseSchema,
  ReadyResponse: ReadyResponseSchema,
  PathSummary: PathSummarySchema,
  PathDetail: PathDetailSchema,
  PathListResponse: PathListResponseSchema,
} as const satisfies Record<string, z.ZodType>;

// R10-MANAGED: paths schemas registered.
