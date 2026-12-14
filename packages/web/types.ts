export type Platform = "factory" | "access";
export type Language = "ar" | "en";
export type Message = [en: string, ar: string];
export type Localize = (message: Message) => string;

export interface ActionState {
  error?: string;
  success?: string;
  decision?: { allowed: boolean; reason: string };
}

export interface Stage {
  number: number;
  name: string;
  nameAr: string;
}

export interface ProductSummary {
  id: string;
  code: string;
  name: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  subprojects: { id: string; code: string; name: string; products: ProductSummary[] }[];
}

export interface FactoryWorkspace {
  name: string;
  projects: Project[];
  stages: Stage[];
  canCreate: boolean;
}

export interface ProductDetail extends ProductSummary {
  stage: number;
  version: number;
  state: "ready" | "in_progress";
  allowedActions: string[];
  rfq: { reference: string; description: string } | null;
  design: {
    reference: string;
    revision: number;
    widthMm: number;
    heightMm: number;
    reviewed: boolean;
  } | null;
  history: { label: string; at: string }[];
}

export interface AccessWorkspace {
  name: string;
  people: { id: string; name: string }[];
  projects: (Pick<Project, "id" | "code" | "name"> & { subprojects?: Project["subprojects"] })[];
  audit: { type: string; at: string; entity: string | null }[];
  memberships: { userId: string; projectId: string }[];
}
