import { supabase } from "@/integrations/supabase/client";

/** Columnas reales de `budget_requests` en el proyecto Supabase en uso. */
export const LIVE_BUDGET_REQUEST_COLUMNS = [
  "id",
  "created_by",
  "approved_by",
  "president_approved_by",
  "property_id",
  "community_id",
  "title",
  "description",
  "category",
  "status",
  "urgency",
  "budget_range_min",
  "budget_range_max",
  "deadline_date",
  "preferred_date",
  "work_location",
  "special_requirements",
  "incident_id",
  "selected_quote_id",
  "voting_winner_quote_id",
  "voting_deadline",
  "requires_president_approval",
  "created_at",
  "updated_at",
] as const;

const LIVE_BUDGET_REQUEST_COLUMN_SET = new Set<string>(LIVE_BUDGET_REQUEST_COLUMNS);

export type LiveBudgetRequestRow = Record<string, unknown> & {
  id?: string;
  created_by?: string | null;
  user_id?: string | null;
};

export type LiveProviderIdentity = {
  id: string;
  user_id: string;
  company_name: string;
  service_categories: string[];
  service_area: string[];
  is_active: boolean;
  verified: boolean;
  role_specific_data: Record<string, unknown>;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * El esquema generado todavía usa `user_id`, `images` y `published_at`.
 * El proyecto vivo identifica al autor con `created_by` y rechaza esas columnas.
 */
export function mapBudgetRequestWrite(
  payload: Record<string, unknown>
): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (key === "user_id") {
      if (mapped.created_by == null && value != null && value !== "") {
        mapped.created_by = value;
      }
      continue;
    }
    if (!LIVE_BUDGET_REQUEST_COLUMN_SET.has(key)) continue;
    mapped[key] = value;
  }

  return mapped;
}

export function normalizeBudgetRequestRow<T extends LiveBudgetRequestRow>(
  row: T | null | undefined
): (T & { user_id: string | null }) | null {
  if (!row) return null;
  const owner =
    (typeof row.user_id === "string" && row.user_id) ||
    (typeof row.created_by === "string" && row.created_by) ||
    null;
  return { ...row, user_id: owner };
}

export function normalizeBudgetRequestRows<T extends LiveBudgetRequestRow>(
  rows: T[] | null | undefined
): Array<T & { user_id: string | null }> {
  return (rows || [])
    .map((row) => normalizeBudgetRequestRow(row))
    .filter((row): row is T & { user_id: string | null } => row != null);
}

/** `incidents.special_requirements` no existe en el esquema vivo. */
export function mapIncidentWrite(
  payload: Record<string, unknown>
): Record<string, unknown> {
  const mapped: Record<string, unknown> = { ...payload };
  const unitNote =
    typeof mapped.special_requirements === "string"
      ? mapped.special_requirements.trim()
      : "";
  delete mapped.special_requirements;

  if (unitNote) {
    const currentLocation =
      typeof mapped.work_location === "string" ? mapped.work_location.trim() : "";
    mapped.work_location = currentLocation
      ? `${currentLocation} (${unitNote})`
      : unitNote;
  }

  return mapped;
}

export function isMissingRelationError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "PGRST205" || error.code === "42P01") return true;
  const message = error.message || "";
  return (
    message.includes("Could not find the table") ||
    message.includes("does not exist")
  );
}

function providerFromRole(role: {
  id: string;
  user_id: string;
  is_verified?: boolean | null;
  is_active?: boolean | null;
  role_specific_data?: unknown;
}): LiveProviderIdentity {
  const roleData = asRecord(role.role_specific_data);
  const categories = asStringArray(
    roleData.selected_services ?? roleData.service_categories
  );
  const serviceArea = asStringArray(roleData.service_area);
  if (typeof roleData.company_city === "string" && roleData.company_city) {
    serviceArea.push(roleData.company_city);
  }

  return {
    id: role.id,
    user_id: role.user_id,
    company_name:
      (typeof roleData.company_name === "string" && roleData.company_name) ||
      "Proveedor",
    service_categories: categories,
    service_area: serviceArea,
    is_active: role.is_active !== false,
    verified: role.is_verified === true,
    role_specific_data: roleData,
  };
}

export async function loadLiveServiceProvider(
  userId: string
): Promise<LiveProviderIdentity> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("id, user_id, role_specific_data, is_verified, is_active")
    .eq("user_id", userId)
    .eq("role_type", "service_provider")
    .maybeSingle();

  if (error) {
    throw new Error(`Error cargando perfil de proveedor: ${error.message}`);
  }
  if (!data?.id) {
    throw new Error("No se encontró el rol de proveedor de servicios");
  }

  return providerFromRole(data);
}

export async function listLiveServiceProviders(): Promise<LiveProviderIdentity[]> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("id, user_id, role_specific_data, is_verified, is_active")
    .eq("role_type", "service_provider")
    .eq("is_verified", true);

  if (error) {
    throw new Error(`Error buscando proveedores: ${error.message}`);
  }

  return (data || [])
    .filter((role) => role.is_active !== false)
    .map((role) => providerFromRole(role));
}

export async function loadLiveAdministratorProfile(userId: string): Promise<{
  roleId: string | null;
  company_name: string;
  company_cif: string;
  contact_email: string;
  contact_phone: string;
  license_number: string;
  notes: string;
  role_specific_data: Record<string, unknown>;
}> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("id, role_specific_data")
    .eq("user_id", userId)
    .eq("role_type", "property_administrator")
    .maybeSingle();

  if (error) {
    throw new Error(`Error cargando el perfil de administrador: ${error.message}`);
  }

  const roleData = asRecord(data?.role_specific_data);
  return {
    roleId: data?.id ?? null,
    company_name: typeof roleData.company_name === "string" ? roleData.company_name : "",
    company_cif:
      (typeof roleData.cif === "string" && roleData.cif) ||
      (typeof roleData.company_cif === "string" && roleData.company_cif) ||
      "",
    contact_email:
      (typeof roleData.business_email === "string" && roleData.business_email) ||
      (typeof roleData.contact_email === "string" && roleData.contact_email) ||
      "",
    contact_phone:
      (typeof roleData.business_phone === "string" && roleData.business_phone) ||
      (typeof roleData.contact_phone === "string" && roleData.contact_phone) ||
      "",
    license_number:
      (typeof roleData.professional_number === "string" && roleData.professional_number) ||
      (typeof roleData.license_number === "string" && roleData.license_number) ||
      "",
    notes: typeof roleData.notes === "string" ? roleData.notes : "",
    role_specific_data: roleData,
  };
}

export async function saveLiveAdministratorProfile(
  userId: string,
  fields: {
    company_name: string;
    company_cif: string;
    contact_email: string;
    contact_phone: string | null;
    license_number: string | null;
    notes: string | null;
  }
): Promise<void> {
  const current = await loadLiveAdministratorProfile(userId);
  const nextData = {
    ...current.role_specific_data,
    company_name: fields.company_name,
    cif: fields.company_cif,
    company_cif: fields.company_cif,
    business_email: fields.contact_email,
    contact_email: fields.contact_email,
    business_phone: fields.contact_phone,
    contact_phone: fields.contact_phone,
    professional_number: fields.license_number,
    license_number: fields.license_number,
    notes: fields.notes,
  };

  if (current.roleId) {
    const { error } = await supabase
      .from("user_roles")
      .update({
        role_specific_data: nextData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", current.roleId);
    if (error) {
      throw new Error(error.message);
    }
    return;
  }

  const { error } = await supabase.from("user_roles").insert({
    user_id: userId,
    role_type: "property_administrator",
    role_specific_data: nextData,
    is_verified: true,
    is_active: false,
  });
  if (error) {
    throw new Error(error.message);
  }
}
