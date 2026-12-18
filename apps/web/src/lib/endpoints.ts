import { api } from "./api";
import type {
  Availability, Category, Customer, Dashboard, Insight, InventoryItem, Invitation, Invoice, LineItem, Me, Member, Paged,
  Payment, PaymentMethod, Priority, Quotation, Recommendation, RequestAnalysis, Role, ServiceRequest, Technician, WOStatus,
  WorkOrderDetail, WorkOrderListItem,
} from "./types";

type Q = Record<string, string | number | boolean | undefined | null>;
const qs = (q: Q = {}) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

const ALL_WORK = ["WorkOrder", "Board", "Dashboard", "Insight", "Tech"] as const;

export const endpoints = api.injectEndpoints({
  endpoints: (b) => ({
    // ── Auth & tenancy ────────────────────────────────────
    login: b.mutation<{ accessToken: string; user: Me }, { email: string; password: string }>({ query: (body) => ({ url: "auth/login", method: "POST", body }) }),
    register: b.mutation<{ id: string; email: string; devVerificationUrl?: string }, { firstName: string; lastName: string; email: string; password: string }>({ query: (body) => ({ url: "auth/register", method: "POST", body }) }),
    me: b.query<Me, void>({ query: () => "auth/me", providesTags: ["Me"] }),
    logout: b.mutation<null, void>({ query: () => ({ url: "auth/logout", method: "POST" }) }),
    verifyEmail: b.mutation<unknown, string>({ query: (token) => `email-verification/verify?token=${encodeURIComponent(token)}`, invalidatesTags: ["Me"] }),
    resendVerification: b.mutation<null, void>({ query: () => ({ url: "email-verification/resend", method: "POST" }) }),
    createOrganization: b.mutation<{ id: string; name: string; slug: string }, { name: string }>({ query: (body) => ({ url: "organizations", method: "POST", body }), invalidatesTags: ["Me"] }),
    acceptInvitation: b.mutation<{ organization: { id: string; name: string } }, string>({ query: (token) => ({ url: "invitations/accept", method: "POST", body: { token } }), invalidatesTags: ["Me"] }),

    settings: b.query<{ id: string; name: string; slug: string; email: string | null; phone: string | null; address: string | null; city: string | null; currency: string; taxRate: string; plan: string; role: Role; membershipId: string; gateways: { gateway: string; mode: string }[]; ai: { enabled: boolean; engine: string }; _count: { members: number; customers: number; workOrders: number } }, void>({ query: () => "org/settings", providesTags: ["Settings"] }),
    updateSettings: b.mutation<unknown, Partial<{ name: string; email: string | null; phone: string | null; address: string | null; city: string | null; taxRate: number }>>({ query: (body) => ({ url: "org/settings", method: "PATCH", body }), invalidatesTags: ["Settings", "Me"] }),

    // ── Dashboard & AI ────────────────────────────────────
    dashboard: b.query<Dashboard, void>({ query: () => "org/analytics/dashboard", providesTags: ["Dashboard"] }),
    revenue: b.query<Dashboard["revenueSeries"], number>({ query: (months) => `org/analytics/revenue?months=${months}`, providesTags: ["Dashboard"] }),
    insights: b.query<{ insights: Insight[]; generatedAt: string; engine: string }, void>({ query: () => "org/ai/insights", providesTags: ["Insight"] }),
    maintenance: b.query<{ customerId: string; customerName: string; phone: string; category: Category; kind: "due" | "recurring"; lastServiceAt: string; dueInDays: number; visits: number; confidence: number; recommendation: string }[], void>({ query: () => "org/ai/predictive-maintenance", providesTags: ["Insight"] }),
    analyst: b.mutation<{ answer: string; highlights: { label: string; value: string }[]; source: string; model: string }, { question: string; history?: { role: "user" | "assistant"; content: string }[] }>({ query: (body) => ({ url: "org/ai/analyst", method: "POST", body }) }),
    classify: b.mutation<RequestAnalysis, { title: string; description: string }>({ query: (body) => ({ url: "org/ai/classify", method: "POST", body }) }),
    recommend: b.mutation<Recommendation[], { workOrderId?: string; category?: Category; scheduledStart?: string; customerId?: string }>({ query: (body) => ({ url: "org/ai/recommend-technicians", method: "POST", body }) }),
    aiInstructions: b.mutation<{ instructions: string; checklist: string[]; source: string }, string>({ query: (id) => ({ url: `org/ai/work-orders/${id}/instructions`, method: "POST" }), invalidatesTags: (_r, _e, id) => [{ type: "WorkOrder", id }] }),
    aiSummary: b.mutation<{ summary: string; source: string }, string>({ query: (id) => ({ url: `org/ai/work-orders/${id}/summary`, method: "POST" }), invalidatesTags: (_r, _e, id) => [{ type: "WorkOrder", id }] }),
    estimate: b.mutation<{ lines: LineItem[]; range: { low: number; high: number }; basis: string; notes: string; source: string }, { category: Category; description: string; priority?: Priority }>({ query: (body) => ({ url: "org/ai/estimate", method: "POST", body }) }),

    // ── Customers ─────────────────────────────────────────
    customers: b.query<Paged<Customer>, Q>({ query: (q) => `org/customers${qs(q)}`, providesTags: ["Customer"] }),
    customer: b.query<Customer & { workOrders: WorkOrderListItem[]; serviceRequests: { id: string; number: string; title: string; status: string; createdAt: string }[]; invoices: Pick<Invoice, "id" | "number" | "status" | "total" | "amountPaid" | "issueDate" | "dueDate">[]; quotations: Pick<Quotation, "id" | "number" | "status" | "total" | "issueDate" | "title">[]; communications: { id: string; channel: string; summary: string; createdAt: string; author: { firstName: string; lastName: string } | null }[]; stats: { jobs: number; completedJobs: number; lifetimeValue: number; balance: number } }, string>({ query: (id) => `org/customers/${id}`, providesTags: (_r, _e, id) => [{ type: "Customer", id }] }),
    createCustomer: b.mutation<Customer, Partial<Customer>>({ query: (body) => ({ url: "org/customers", method: "POST", body }), invalidatesTags: ["Customer"] }),
    updateCustomer: b.mutation<Customer, { id: string } & Partial<Customer>>({ query: ({ id, ...body }) => ({ url: `org/customers/${id}`, method: "PATCH", body }), invalidatesTags: ["Customer"] }),
    logCommunication: b.mutation<unknown, { id: string; channel: string; summary: string }>({ query: ({ id, ...body }) => ({ url: `org/customers/${id}/communications`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "Customer", id: a.id }] }),

    // ── Service requests ──────────────────────────────────
    requests: b.query<Paged<ServiceRequest> & { statusCounts: Record<string, number> }, Q>({ query: (q) => `org/service-requests${qs(q)}`, providesTags: ["Request"] }),
    request: b.query<ServiceRequest, string>({ query: (id) => `org/service-requests/${id}`, providesTags: (_r, _e, id) => [{ type: "Request", id }] }),
    createRequest: b.mutation<ServiceRequest, Record<string, unknown>>({ query: (body) => ({ url: "org/service-requests", method: "POST", body }), invalidatesTags: ["Request", "Dashboard"] }),
    updateRequest: b.mutation<ServiceRequest, { id: string; status?: string; category?: Category; priority?: Priority }>({ query: ({ id, ...body }) => ({ url: `org/service-requests/${id}`, method: "PATCH", body }), invalidatesTags: ["Request", "Dashboard"] }),
    analyzeRequest: b.mutation<ServiceRequest, string>({ query: (id) => ({ url: `org/service-requests/${id}/analyze`, method: "POST" }), invalidatesTags: ["Request"] }),
    convertRequest: b.mutation<{ id: string; number: string }, { id: string } & Record<string, unknown>>({ query: ({ id, ...body }) => ({ url: `org/service-requests/${id}/convert`, method: "POST", body }), invalidatesTags: ["Request", "Customer", ...ALL_WORK] }),

    // ── Work orders ───────────────────────────────────────
    workOrders: b.query<Paged<WorkOrderListItem> & { statusCounts: Record<string, number> }, Q>({ query: (q) => `org/work-orders${qs(q)}`, providesTags: ["WorkOrder"] }),
    workOrder: b.query<WorkOrderDetail, string>({ query: (id) => `org/work-orders/${id}`, providesTags: (_r, _e, id) => [{ type: "WorkOrder", id }] }),
    board: b.query<{ technicians: { id: string; user: { firstName: string; lastName: string }; technicianProfile: { color: string; availability: Availability; skills: Category[] } | null }[]; jobs: WorkOrderListItem[]; backlog: WorkOrderListItem[] }, { from: string; to: string }>({ query: (q) => `org/work-orders/board/schedule${qs(q)}`, providesTags: ["Board"] }),
    createWorkOrder: b.mutation<{ id: string; number: string }, Record<string, unknown>>({ query: (body) => ({ url: "org/work-orders", method: "POST", body }), invalidatesTags: [...ALL_WORK] }),
    updateWorkOrder: b.mutation<unknown, { id: string } & Record<string, unknown>>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}`, method: "PATCH", body }), invalidatesTags: [...ALL_WORK] }),
    assignWorkOrder: b.mutation<unknown, { id: string; technicianId: string | null; scheduledStart?: string | null; scheduledEnd?: string | null }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/assign`, method: "POST", body }), invalidatesTags: [...ALL_WORK] }),
    setStatus: b.mutation<unknown, { id: string; status: WOStatus; note?: string; resolution?: string; approvedByName?: string; customerRating?: number }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/status`, method: "POST", body }), invalidatesTags: [...ALL_WORK, "Invoice"] }),
    addNote: b.mutation<unknown, { id: string; body: string; isInternal: boolean }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/notes`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }] }),
    addChecklist: b.mutation<unknown, { id: string; label: string }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/checklist`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }] }),
    toggleChecklist: b.mutation<unknown, { id: string; itemId: string; isDone: boolean }>({
      query: ({ id, itemId, isDone }) => ({ url: `org/work-orders/${id}/checklist/${itemId}`, method: "PATCH", body: { isDone } }),
      async onQueryStarted({ id, itemId, isDone }, { dispatch, queryFulfilled }) {
        const patch = dispatch(endpoints.util.updateQueryData("workOrder", id, (draft) => {
          const item = draft.checklist.find((c) => c.id === itemId);
          if (item) item.isDone = isDone;
        }));
        queryFulfilled.catch(patch.undo);
      },
    }),
    startTimer: b.mutation<unknown, string>({ query: (id) => ({ url: `org/work-orders/${id}/time/start`, method: "POST" }), invalidatesTags: (_r, _e, id) => [{ type: "WorkOrder", id }] }),
    stopTimer: b.mutation<unknown, string>({ query: (id) => ({ url: `org/work-orders/${id}/time/stop`, method: "POST", body: {} }), invalidatesTags: (_r, _e, id) => [{ type: "WorkOrder", id }] }),
    logTime: b.mutation<unknown, { id: string; minutes: number; note?: string }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/time`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }] }),
    uploadPhotos: b.mutation<unknown, { id: string; form: FormData }>({ query: ({ id, form }) => ({ url: `org/work-orders/${id}/photos`, method: "POST", body: form }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }] }),
    deletePhoto: b.mutation<unknown, { id: string; photoId: string }>({ query: ({ id, photoId }) => ({ url: `org/work-orders/${id}/photos/${photoId}`, method: "DELETE" }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }] }),
    addMaterial: b.mutation<unknown, { id: string; inventoryItemId: string; quantity: number }>({ query: ({ id, ...body }) => ({ url: `org/work-orders/${id}/materials`, method: "POST", body }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }, "Inventory"] }),
    removeMaterial: b.mutation<unknown, { id: string; usageId: string }>({ query: ({ id, usageId }) => ({ url: `org/work-orders/${id}/materials/${usageId}`, method: "DELETE" }), invalidatesTags: (_r, _e, a) => [{ type: "WorkOrder", id: a.id }, "Inventory"] }),

    // ── Technicians & team ────────────────────────────────
    technicians: b.query<Technician[], void>({ query: () => "org/technicians", providesTags: ["Tech"] }),
    technician: b.query<{ id: string; user: { firstName: string; lastName: string; email: string; phone?: string | null }; technicianProfile: Technician["profile"]; assignedWorkOrders: (WorkOrderListItem & { customerRating: number | null })[]; summary: { hours30: number; completed: number; rating: number | null } }, string>({ query: (id) => `org/technicians/${id}`, providesTags: ["Tech"] }),
    saveTechProfile: b.mutation<unknown, { membershipId: string } & Record<string, unknown>>({ query: ({ membershipId, ...body }) => ({ url: `org/technicians/${membershipId}/profile`, method: "PUT", body }), invalidatesTags: ["Tech", "Board"] }),
    setAvailability: b.mutation<unknown, { membershipId: string; availability: Availability }>({ query: ({ membershipId, ...body }) => ({ url: `org/technicians/${membershipId}/availability`, method: "PATCH", body }), invalidatesTags: ["Tech", "Board", "Dashboard"] }),
    members: b.query<Member[], string>({ query: (orgId) => `members/${orgId}`, providesTags: ["Team"] }),
    updateMemberRole: b.mutation<unknown, { orgId: string; memberId: string; role: Role }>({ query: ({ orgId, memberId, role }) => ({ url: `members/${orgId}/${memberId}/role`, method: "PATCH", body: { role } }), invalidatesTags: ["Team", "Tech"] }),
    invitations: b.query<Invitation[], string>({ query: (orgId) => `invitations/${orgId}`, providesTags: ["Team"] }),
    invite: b.mutation<Invitation & { devInviteUrl?: string }, { orgId: string; email: string; role: Role }>({ query: ({ orgId, ...body }) => ({ url: `invitations/${orgId}`, method: "POST", body }), invalidatesTags: ["Team"] }),
    revokeInvite: b.mutation<unknown, { orgId: string; id: string }>({ query: ({ orgId, id }) => ({ url: `invitations/${orgId}/${id}/revoke`, method: "PATCH" }), invalidatesTags: ["Team"] }),
    resendInvite: b.mutation<{ devInviteUrl?: string }, { orgId: string; id: string }>({ query: ({ orgId, id }) => ({ url: `invitations/${orgId}/${id}/resend`, method: "POST" }), invalidatesTags: ["Team"] }),

    // ── Inventory ─────────────────────────────────────────
    inventory: b.query<Paged<InventoryItem> & { categories: { category: string; count: number }[]; summary: { stockValue: number; lowStock: number; totalItems: number } }, Q>({ query: (q) => `org/inventory/items${qs(q)}`, providesTags: ["Inventory"] }),
    inventoryItem: b.query<InventoryItem & { transactions: { id: string; type: string; quantity: string; balanceAfter: string; reference: string | null; note: string | null; createdAt: string; createdBy: { firstName: string; lastName: string } | null }[] }, string>({ query: (id) => `org/inventory/items/${id}`, providesTags: ["Inventory"] }),
    createItem: b.mutation<InventoryItem, Record<string, unknown>>({ query: (body) => ({ url: "org/inventory/items", method: "POST", body }), invalidatesTags: ["Inventory", "Dashboard", "Insight"] }),
    updateItem: b.mutation<InventoryItem, { id: string } & Record<string, unknown>>({ query: ({ id, ...body }) => ({ url: `org/inventory/items/${id}`, method: "PATCH", body }), invalidatesTags: ["Inventory"] }),
    adjustStock: b.mutation<InventoryItem, { id: string; type: "PURCHASE" | "ADJUSTMENT"; quantity: number; note?: string; reference?: string; unitCost?: number }>({ query: ({ id, ...body }) => ({ url: `org/inventory/items/${id}/adjust`, method: "POST", body }), invalidatesTags: ["Inventory", "Dashboard", "Insight"] }),
    stockLedger: b.query<Paged<{ id: string; type: string; quantity: string; balanceAfter: string; reference: string | null; note: string | null; createdAt: string; item: { id: string; name: string; sku: string; unit: string }; createdBy: { firstName: string; lastName: string } | null }>, Q>({ query: (q) => `org/inventory/transactions${qs(q)}`, providesTags: ["Inventory"] }),

    // ── Billing ───────────────────────────────────────────
    quotes: b.query<Paged<Quotation> & { statusCounts: Record<string, { count: number; total: number }> }, Q>({ query: (q) => `org/quotations${qs(q)}`, providesTags: ["Quote"] }),
    quote: b.query<Quotation, string>({ query: (id) => `org/quotations/${id}`, providesTags: (_r, _e, id) => [{ type: "Quote", id }] }),
    createQuote: b.mutation<Quotation, Record<string, unknown>>({ query: (body) => ({ url: "org/quotations", method: "POST", body }), invalidatesTags: ["Quote", "WorkOrder"] }),
    updateQuote: b.mutation<Quotation, { id: string } & Record<string, unknown>>({ query: ({ id, ...body }) => ({ url: `org/quotations/${id}`, method: "PUT", body }), invalidatesTags: ["Quote"] }),
    quoteStatus: b.mutation<Quotation, { id: string; status: "SENT" | "APPROVED" | "REJECTED" | "DRAFT" }>({ query: ({ id, status }) => ({ url: `org/quotations/${id}/status`, method: "POST", body: { status } }), invalidatesTags: ["Quote"] }),
    convertQuote: b.mutation<Invoice, string>({ query: (id) => ({ url: `org/quotations/${id}/convert`, method: "POST" }), invalidatesTags: ["Quote", "Invoice", "Dashboard"] }),

    invoices: b.query<Paged<Invoice> & { statusCounts: Record<string, { count: number; total: number; due: number }> }, Q>({ query: (q) => `org/invoices${qs(q)}`, providesTags: ["Invoice"] }),
    invoice: b.query<Invoice, string>({ query: (id) => `org/invoices/${id}`, providesTags: (_r, _e, id) => [{ type: "Invoice", id }] }),
    createInvoice: b.mutation<Invoice, Record<string, unknown>>({ query: (body) => ({ url: "org/invoices", method: "POST", body }), invalidatesTags: ["Invoice", "Dashboard"] }),
    updateInvoice: b.mutation<Invoice, { id: string } & Record<string, unknown>>({ query: ({ id, ...body }) => ({ url: `org/invoices/${id}`, method: "PUT", body }), invalidatesTags: ["Invoice"] }),
    invoiceFromJob: b.mutation<Invoice, string>({ query: (workOrderId) => ({ url: `org/invoices/from-work-order/${workOrderId}`, method: "POST" }), invalidatesTags: ["Invoice", "WorkOrder"] }),
    issueInvoice: b.mutation<Invoice, string>({ query: (id) => ({ url: `org/invoices/${id}/issue`, method: "POST" }), invalidatesTags: ["Invoice", "Dashboard"] }),
    voidInvoice: b.mutation<Invoice, string>({ query: (id) => ({ url: `org/invoices/${id}/void`, method: "POST" }), invalidatesTags: ["Invoice", "Dashboard"] }),
    recordPayment: b.mutation<Payment, { id: string; amount: number; method: PaymentMethod; reference?: string }>({ query: ({ id, ...body }) => ({ url: `org/invoices/${id}/payments`, method: "POST", body }), invalidatesTags: ["Invoice", "Payment", "Dashboard", "Insight"] }),
    payments: b.query<Paged<Payment> & { byMethod: { method: PaymentMethod; count: number; total: number }[] }, Q>({ query: (q) => `org/payments${qs(q)}`, providesTags: ["Payment"] }),

    // ── Super admin ───────────────────────────────────────
    adminOverview: b.query<{ organizations: number; users: number; workOrders30d: number; gmv30d: number; newOrganizations30d: number }, void>({ query: () => "admin/overview", providesTags: ["Admin"] }),
    adminOrgs: b.query<{ id: string; name: string; slug: string; city: string | null; plan: string; isActive: boolean; createdAt: string; _count: { members: number; customers: number; workOrders: number }; owner: { firstName: string; lastName: string; email: string } | null }[], void>({ query: () => "admin/organizations", providesTags: ["Admin"] }),
    adminUpdateOrg: b.mutation<unknown, { id: string; isActive?: boolean; plan?: string }>({ query: ({ id, ...body }) => ({ url: `admin/organizations/${id}`, method: "PATCH", body }), invalidatesTags: ["Admin"] }),
  }),
});

export const {
  useLoginMutation, useRegisterMutation, useMeQuery, useLogoutMutation, useVerifyEmailMutation, useResendVerificationMutation,
  useCreateOrganizationMutation, useAcceptInvitationMutation, useSettingsQuery, useUpdateSettingsMutation,
  useDashboardQuery, useRevenueQuery, useInsightsQuery, useMaintenanceQuery, useAnalystMutation, useClassifyMutation,
  useRecommendMutation, useAiInstructionsMutation, useAiSummaryMutation, useEstimateMutation,
  useCustomersQuery, useCustomerQuery, useCreateCustomerMutation, useUpdateCustomerMutation, useLogCommunicationMutation,
  useRequestsQuery, useRequestQuery, useCreateRequestMutation, useUpdateRequestMutation, useAnalyzeRequestMutation, useConvertRequestMutation,
  useWorkOrdersQuery, useWorkOrderQuery, useBoardQuery, useCreateWorkOrderMutation, useUpdateWorkOrderMutation, useAssignWorkOrderMutation,
  useSetStatusMutation, useAddNoteMutation, useAddChecklistMutation, useToggleChecklistMutation, useStartTimerMutation, useStopTimerMutation,
  useLogTimeMutation, useUploadPhotosMutation, useDeletePhotoMutation, useAddMaterialMutation, useRemoveMaterialMutation,
  useTechniciansQuery, useTechnicianQuery, useSaveTechProfileMutation, useSetAvailabilityMutation,
  useMembersQuery, useUpdateMemberRoleMutation, useInvitationsQuery, useInviteMutation, useRevokeInviteMutation, useResendInviteMutation,
  useInventoryQuery, useInventoryItemQuery, useCreateItemMutation, useUpdateItemMutation, useAdjustStockMutation, useStockLedgerQuery,
  useQuotesQuery, useQuoteQuery, useCreateQuoteMutation, useUpdateQuoteMutation, useQuoteStatusMutation, useConvertQuoteMutation,
  useInvoicesQuery, useInvoiceQuery, useCreateInvoiceMutation, useUpdateInvoiceMutation, useInvoiceFromJobMutation, useIssueInvoiceMutation,
  useVoidInvoiceMutation, useRecordPaymentMutation, usePaymentsQuery,
  useAdminOverviewQuery, useAdminOrgsQuery, useAdminUpdateOrgMutation,
} = endpoints;
