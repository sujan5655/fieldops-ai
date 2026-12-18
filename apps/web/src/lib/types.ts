export type Role = "OWNER" | "ADMIN" | "DISPATCHER" | "TECHNICIAN" | "ACCOUNTANT";
export type Category = "HVAC" | "ELECTRICAL" | "PLUMBING" | "APPLIANCE" | "EQUIPMENT" | "GENERAL";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type WOStatus = "PENDING" | "SCHEDULED" | "DISPATCHED" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED" | "APPROVED" | "CANCELLED";
export type RequestStatus = "NEW" | "REVIEWED" | "CONVERTED" | "REJECTED";
export type QuoteStatus = "DRAFT" | "SENT" | "APPROVED" | "REJECTED" | "EXPIRED" | "CONVERTED";
export type InvoiceStatus = "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "VOID";
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "KHALTI" | "ESEWA" | "STRIPE";
export type Availability = "AVAILABLE" | "ON_JOB" | "OFF_DUTY" | "ON_LEAVE";
export type Decimalish = string | number;

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface Me {
  id: string; firstName: string; lastName: string; email: string; phone?: string | null;
  emailVerifiedAt: string | null; isSuperAdmin: boolean;
  memberships: { id: string; role: Role; organization: { id: string; name: string; slug: string } }[];
}

export interface PersonRef { firstName: string; lastName: string }
export interface TechRef { id: string; user: PersonRef; technicianProfile?: { color: string } | null }

export interface Customer {
  id: string; type: "RESIDENTIAL" | "COMMERCIAL"; name: string; companyName?: string | null; email?: string | null;
  phone: string; address: string; city: string; latitude?: number | null; longitude?: number | null;
  notes?: string | null; tags: string[]; createdAt: string;
  jobCount?: number; lastJobAt?: string | null; lifetimeValue?: number; balance?: number;
}

export interface RequestAnalysis {
  category: Category; categoryLabel: string; priority: Priority; confidence: number; summary: string;
  suggestedSkills: string[]; estimatedHours: number; checklist: string[]; signals: string[];
  questionsForCustomer: string[]; safetyNotes: string[]; source?: "llm" | "rules"; model?: string; analyzedAt?: string;
}

export interface ServiceRequest {
  id: string; number: string; trackingCode: string; contactName: string; contactPhone: string; contactEmail?: string | null;
  address: string; title: string; description: string; category: Category | null; priority: Priority;
  source: "PORTAL" | "PHONE" | "WHATSAPP" | "EMAIL" | "WALK_IN"; status: RequestStatus; attachments: string[];
  preferredDate?: string | null; aiAnalysis: RequestAnalysis | null; createdAt: string;
  customer?: (Customer & { workOrders?: WorkOrderListItem[] }) | null;
  workOrder?: { id: string; number: string; status: WOStatus } | null;
}

export interface WorkOrderListItem {
  id: string; number: string; title: string; status: WOStatus; priority: Priority; category: Category; address: string;
  scheduledStart: string | null; scheduledEnd: string | null; estimatedHours: Decimalish | null; createdAt: string; completedAt: string | null;
  customer: { id: string; name: string; phone?: string }; technician: TechRef | null; _count?: { photos: number; notes: number };
}

export interface WorkOrderDetail extends WorkOrderListItem {
  description: string; instructions: string | null; aiSummary: string | null; resolution: string | null;
  startedAt: string | null; approvedAt: string | null; approvedByName: string | null; customerRating: number | null;
  customer: Customer;
  serviceRequest: { id: string; number: string; attachments: string[]; aiAnalysis: RequestAnalysis | null; source: string; createdAt: string } | null;
  technician: (TechRef & { user: PersonRef & { id: string; email: string; phone?: string | null }; technicianProfile: { color: string; hourlyRate: Decimalish; skills: Category[] } | null }) | null;
  notes: { id: string; body: string; isInternal: boolean; createdAt: string; author: PersonRef | null }[];
  checklist: { id: string; label: string; isDone: boolean; position: number }[];
  timeEntries: { id: string; startedAt: string; endedAt: string | null; minutes: number | null; note?: string | null; membership: { user: PersonRef } }[];
  photos: { id: string; url: string; kind: "BEFORE" | "AFTER" | "OTHER"; caption: string | null; createdAt: string }[];
  materials: { id: string; quantity: Decimalish; unitPrice: Decimalish; inventoryItem: { id: string; name: string; sku: string; unit: string } }[];
  quotations: { id: string; number: string; status: QuoteStatus; total: Decimalish }[];
  invoices: { id: string; number: string; status: InvoiceStatus; total: Decimalish; amountPaid: Decimalish }[];
  activity: Activity[];
  totals: { minutes: number; hours: number; materialsTotal: number; runningTimer: { id: string; startedAt: string } | null };
}

export interface Activity { id: string; action: string; message: string; createdAt: string; actor?: PersonRef | string | null; entityType?: string; entityId?: string }

export interface Technician {
  membershipId: string; joinedAt: string;
  user: { id: string; firstName: string; lastName: string; email: string; phone?: string | null };
  profile: { skills: Category[]; certifications: string[]; hourlyRate: Decimalish; availability: Availability; serviceArea?: string | null; color: string; baseLatitude?: number | null; baseLongitude?: number | null } | null;
  stats: TechStat | null;
}
export interface TechStat { membershipId: string; name: string; color: string; availability: Availability; completed: number; open: number; hours: number; revenue: number; rating: number | null }

export interface Recommendation {
  membershipId: string; name: string; color: string; skills: Category[]; availability: Availability; jobsThatDay: number;
  distanceKm: number | null; rating: number | null; conflict: boolean; score: number; reasons: string[];
}

export interface InventoryItem {
  id: string; sku: string; name: string; category: string; unit: string; quantity: Decimalish; reorderLevel: Decimalish;
  costPrice: Decimalish; sellPrice: Decimalish; location?: string | null; supplier?: string | null; isLow?: boolean;
}

export interface LineItem { id?: string; kind: "LABOR" | "PART" | "SERVICE" | "OTHER"; description: string; quantity: Decimalish; unitPrice: Decimalish; total?: Decimalish }

export interface OrgInfo { name: string; email?: string | null; phone?: string | null; address?: string | null; city?: string | null; currency: string }

export interface Quotation {
  id: string; number: string; status: QuoteStatus; title: string; issueDate: string; validUntil: string; notes: string | null;
  subtotal: Decimalish; discount: Decimalish; taxRate: Decimalish; taxAmount: Decimalish; total: Decimalish; aiGenerated: boolean;
  customer: Customer; items: LineItem[]; workOrder?: { id: string; number: string; title?: string } | null;
  invoice?: { id: string; number: string; status: InvoiceStatus } | null; organization?: OrgInfo;
}

export interface Payment {
  id: string; amount: Decimalish; method: PaymentMethod; status: "PENDING" | "COMPLETED" | "FAILED" | "REFUNDED";
  reference: string | null; receiptNumber: string | null; paidAt: string | null; createdAt: string;
  invoice?: { id: string; number: string; customer: { id: string; name: string } };
}

export interface Invoice {
  id: string; number: string; status: InvoiceStatus; issueDate: string; dueDate: string; notes: string | null;
  subtotal: Decimalish; discount: Decimalish; taxRate: Decimalish; taxAmount: Decimalish; total: Decimalish; amountPaid: Decimalish;
  customer: Customer; items: LineItem[]; payments: Payment[];
  workOrder?: { id: string; number: string; title?: string; aiSummary?: string | null } | null; quotation?: { id: string; number: string } | null;
  organization?: OrgInfo; payLink?: string;
}

export interface Insight { id: string; severity: "critical" | "warning" | "opportunity" | "info"; title: string; detail: string; action?: { label: string; href: string } }

export interface Dashboard {
  kpis: {
    revenueThisMonth: number; revenueLastMonth: number; revenueLastMonthToDate: number; outstanding: number; overdueAmount: number; overdueCount: number;
    openWorkOrders: number; jobsToday: number; newRequests: number; completed30: number; completionRate: number;
    avgCompletionHours: number; avgTurnaroundHours: number; avgRating: number | null; lowStock: number;
  };
  revenueSeries: { month: string; label: string; revenue: number; invoiced: number; jobsCompleted: number }[];
  jobsByStatus: { status: WOStatus; count: number }[];
  jobsByCategory: { category: Category; count: number }[];
  technicians: TechStat[];
  today: WorkOrderListItem[];
  recentActivity: (Activity & { actor: string })[];
}

export interface Member { id: string; role: Role; joinedAt: string; user: { id: string; firstName: string; lastName: string; email: string; emailVerifiedAt: string | null } }
export interface Invitation { id: string; email: string; role: Role; status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED"; expiresAt: string; createdAt: string; invitedBy?: PersonRef }
