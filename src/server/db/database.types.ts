
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "application_documents": {
                  Row: {
                    "application_id": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["proof_document_kind"],"mime_type": string,"size_bytes": number,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["proof_document_kind"],"mime_type": string,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "application_id"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["proof_document_kind"],"mime_type"?: string,"size_bytes"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_documents_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "captain_applications"
      referencedColumns: ["id"]
    }
                  ]
                },"application_returns": {
                  Row: {
                    "application_id": string,"documents": (Database["public"]['Enums']["proof_document_kind"])[],"id": string,"note": string | null,"reasons": (string)[],"resent_at": string | null,"returned_at": string,"returned_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"documents": (Database["public"]['Enums']["proof_document_kind"])[],"id"?: string,"note"?: string | null,"reasons": (string)[],"resent_at"?: string | null,"returned_at"?: string,"returned_by"?: string | null
                  }
                  Update: {
                    "application_id"?: string,"documents"?: (Database["public"]['Enums']["proof_document_kind"])[],"id"?: string,"note"?: string | null,"reasons"?: (string)[],"resent_at"?: string | null,"returned_at"?: string,"returned_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_returns_application_id_fkey"
      columns: ["application_id"]
isOneToOne: false
      referencedRelation: "captain_applications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "application_returns_returned_by_fkey"
      columns: ["returned_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"barangays": {
                  Row: {
                    "city_id": string,"id": string,"is_test": boolean,"name": string,"psgc_code": string,"search_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city_id": string,"id"?: string,"is_test"?: boolean,"name": string,"psgc_code": string,"search_name"?: never
                  }
                  Update: {
                    "city_id"?: string,"id"?: string,"is_test"?: boolean,"name"?: string,"psgc_code"?: string,"search_name"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "barangays_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    }
                  ]
                },"captain_applications": {
                  Row: {
                    "attested_at": string | null,"barangay_id": string,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_emailed_at": string | null,"dilg_confirmed_on": string | null,"id": string,"invite_id": string,"status": Database["public"]['Enums']["captain_application_status"],"submitted_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attested_at"?: string | null,"barangay_id": string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_emailed_at"?: string | null,"dilg_confirmed_on"?: string | null,"id"?: string,"invite_id": string,"status"?: Database["public"]['Enums']["captain_application_status"],"submitted_at"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "attested_at"?: string | null,"barangay_id"?: string,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_emailed_at"?: string | null,"dilg_confirmed_on"?: string | null,"id"?: string,"invite_id"?: string,"status"?: Database["public"]['Enums']["captain_application_status"],"submitted_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "captain_applications_barangay_id_fkey"
      columns: ["barangay_id"]
isOneToOne: false
      referencedRelation: "barangays"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "captain_applications_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "captain_applications_invite_id_fkey"
      columns: ["invite_id"]
isOneToOne: true
      referencedRelation: "captain_invites"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "captain_applications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"captain_invite_events": {
                  Row: {
                    "action": Database["public"]['Enums']["captain_invite_action"],"admin_id": string,"created_at": string,"id": string,"invite_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["captain_invite_action"],"admin_id": string,"created_at"?: string,"id"?: string,"invite_id": string
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["captain_invite_action"],"admin_id"?: string,"created_at"?: string,"id"?: string,"invite_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "captain_invite_events_admin_id_fkey"
      columns: ["admin_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "captain_invite_events_invite_id_fkey"
      columns: ["invite_id"]
isOneToOne: false
      referencedRelation: "captain_invites"
      referencedColumns: ["id"]
    }
                  ]
                },"captain_invites": {
                  Row: {
                    "barangay_id": string,"code_hash": string,"created_at": string,"created_by": string,"email": string,"expires_at": string,"full_name": string,"id": string,"language": string,"send_id": string,"sent_at": string | null,"status": Database["public"]['Enums']["captain_invite_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "barangay_id": string,"code_hash": string,"created_at"?: string,"created_by": string,"email": string,"expires_at": string,"full_name": string,"id"?: string,"language": string,"send_id": string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["captain_invite_status"]
                  }
                  Update: {
                    "barangay_id"?: string,"code_hash"?: string,"created_at"?: string,"created_by"?: string,"email"?: string,"expires_at"?: string,"full_name"?: string,"id"?: string,"language"?: string,"send_id"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["captain_invite_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "captain_invites_barangay_id_fkey"
      columns: ["barangay_id"]
isOneToOne: false
      referencedRelation: "barangays"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "captain_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"cities": {
                  Row: {
                    "id": string,"is_test": boolean,"kind": Database["public"]['Enums']["city_kind"],"name": string,"province_id": string,"psgc_code": string,"search_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"is_test"?: boolean,"kind": Database["public"]['Enums']["city_kind"],"name": string,"province_id": string,"psgc_code": string,"search_name"?: never
                  }
                  Update: {
                    "id"?: string,"is_test"?: boolean,"kind"?: Database["public"]['Enums']["city_kind"],"name"?: string,"province_id"?: string,"psgc_code"?: string,"search_name"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "cities_province_id_fkey"
      columns: ["province_id"]
isOneToOne: false
      referencedRelation: "provinces"
      referencedColumns: ["id"]
    }
                  ]
                },"provinces": {
                  Row: {
                    "id": string,"name": string,"psgc_code": string,"region_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"name": string,"psgc_code": string,"region_id": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"psgc_code"?: string,"region_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provinces_region_id_fkey"
      columns: ["region_id"]
isOneToOne: false
      referencedRelation: "regions"
      referencedColumns: ["id"]
    }
                  ]
                },"regions": {
                  Row: {
                    "id": string,"name": string,"psgc_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"name": string,"psgc_code": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"psgc_code"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_identities": {
                  Row: {
                    "created_at": string,"external_id": string,"provider": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"external_id": string,"provider": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"external_id"?: string,"provider"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_identities_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "barangay_id": string | null,"city_id": string | null,"granted_at": string,"granted_by": string | null,"id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "barangay_id"?: string | null,"city_id"?: string | null,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "barangay_id"?: string | null,"city_id"?: string | null,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_barangay_id_fkey"
      columns: ["barangay_id"]
isOneToOne: false
      referencedRelation: "barangays"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"status": Database["public"]['Enums']["user_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id"?: string,"status"?: Database["public"]['Enums']["user_status"]
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"status"?: Database["public"]['Enums']["user_status"]
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_activate_barangay":
{ Args: { "p_application_id": string,"p_dilg_confirmed_on": string }; Returns: {
              "barangay_name": string,"city_name": string,"email": string,"full_name": string,"language": string,"outcome": string
            }[]
                           },
"admin_barangay_application":
{ Args: { "p_barangay_id": string }; Returns: {
              "application_id": string,"application_status": string,"attested_at": string,"barangay_id": string,"barangay_name": string,"city_name": string,"decided_at": string,"decided_by_name": string,"decision_emailed_at": string,"dilg_confirmed_on": string,"documents": Json,"email": string,"full_name": string,"is_test": boolean,"province_name": string,"resent_at": string,"return_documents": (string)[],"return_note": string,"return_reasons": (string)[],"returned_at": string,"returned_by_name": string,"status": string,"submitted_at": string
            }[]
                           },
"admin_create_captain_invite":
{ Args: { "p_barangay_id": string,"p_email": string,"p_full_name": string,"p_language": string }; Returns: {
              "code": string,"expires_at": string,"invite_id": string,"send_id": string
            }[]
                           },
"admin_decision_email":
{ Args: { "p_application_id": string }; Returns: {
              "barangay_name": string,"city_name": string,"decided_at": string,"documents": (Database["public"]['Enums']["proof_document_kind"])[],"email": string,"emailed_at": string,"full_name": string,"has_note": boolean,"language": string,"reasons": (string)[],"status": string
            }[]
                           },
"admin_invite_barangays":
{ Args: { "p_province_code": string }; Returns: {
              "barangay_id": string,"barangay_name": string,"city_name": string,"is_test": boolean,"state": string
            }[]
                           },
"admin_list_barangays":
{ Args: { "p_city_code"?: string,"p_page"?: number,"p_province_code"?: string,"p_search"?: string,"p_status"?: string }; Returns: {
              "barangay_id": string,"barangay_name": string,"city_name": string,"is_test": boolean,"province_name": string,"status": string,"total_count": number
            }[]
                           },
"admin_list_captain_invites":
{ Args: { "p_page"?: number }; Returns: {
              "barangay_name": string,"city_name": string,"email": string,"expires_at": string,"full_name": string,"invite_id": string,"is_test": boolean,"sent_at": string,"status": string,"total_count": number
            }[]
                           },
"admin_mark_captain_invite_sent":
{ Args: { "p_send_id": string }; Returns: undefined
                           },
"admin_mark_decision_emailed":
{ Args: { "p_application_id": string,"p_decided_at"?: string,"p_status": string }; Returns: boolean
                           },
"admin_resend_captain_invite":
{ Args: { "p_invite_id": string }; Returns: {
              "barangay_name": string,"city_name": string,"code": string,"email": string,"expires_at": string,"full_name": string,"invite_id": string,"language": string,"send_id": string
            }[]
                           },
"admin_return_application":
{ Args: { "p_application_id": string,"p_documents": (Database["public"]['Enums']["proof_document_kind"])[],"p_note": string,"p_reasons": (string)[] }; Returns: {
              "barangay_name": string,"city_name": string,"email": string,"full_name": string,"has_note": boolean,"language": string,"outcome": string,"returned_at": string
            }[]
                           },
"admin_revoke_captain_invite":
{ Args: { "p_invite_id": string }; Returns: undefined
                           },
"begin_captain_join":
{ Args: { "p_code": string,"p_ip_hash": string }; Returns: {
              "email": string,"outcome": string
            }[]
                           },
"check_captain_invite_code":
{ Args: { "p_code": string,"p_ip_hash": string }; Returns: {
              "barangay_name": string,"city_name": string,"expires_at": string,"full_name": string,"outcome": string
            }[]
                           },
"claim_captain_invite":
{ Args: { "p_code": string }; Returns: string
                           },
"cleanup_daily":
{ Args: Record<PropertyKey, never>; Returns: {
              "path": string
            }[]
                           },
"forget_deleted_documents":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_proof_document":
{ Args: { "p_kind": Database["public"]['Enums']["proof_document_kind"],"p_path": string }; Returns: {
              "outcome": string,"previous_path": string
            }[]
                           },
"reserve_proof_upload":
{ Args: { "p_kind": Database["public"]['Enums']["proof_document_kind"],"p_path": string }; Returns: string
                           },
"submit_captain_application":
{ Args: { "p_attested": boolean }; Returns: {
              "application_id": string,"barangay_name": string,"city_name": string,"kinds": (Database["public"]['Enums']["proof_document_kind"])[],"outcome": string,"sent_at": string
            }[]
                           }
          }
          Enums: {
            "app_role": "resident"|"worker"|"captain"|"mayor"|"admin","captain_application_status": "unfinished"|"awaiting_check"|"returned"|"rejected"|"activated","captain_invite_action": "created"|"resent"|"revoked","captain_invite_status": "not_sent"|"sent"|"used"|"expired"|"revoked","city_kind": "city"|"municipality","proof_document_kind": "id"|"oath"|"proclamation","user_status": "active"|"disabled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["resident", "worker", "captain", "mayor", "admin"],"captain_application_status": ["unfinished", "awaiting_check", "returned", "rejected", "activated"],"captain_invite_action": ["created", "resent", "revoked"],"captain_invite_status": ["not_sent", "sent", "used", "expired", "revoked"],"city_kind": ["city", "municipality"],"proof_document_kind": ["id", "oath", "proclamation"],"user_status": ["active", "disabled"]
          }
        }
} as const
