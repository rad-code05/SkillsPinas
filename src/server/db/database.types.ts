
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
            "audit_log": {
                  Row: {
                    "action": string,"actor_role": string | null,"actor_user_id": string | null,"at": string,"changed_fields": (string)[],"id": number,"new_values": Json | null,"old_values": Json | null,"reason_code": string | null,"record_id": string | null,"table_name": string,"via": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_role"?: string | null,"actor_user_id"?: string | null,"at"?: string,"changed_fields"?: (string)[],"id"?: never,"new_values"?: Json | null,"old_values"?: Json | null,"reason_code"?: string | null,"record_id"?: string | null,"table_name": string,"via": string
                  }
                  Update: {
                    "action"?: string,"actor_role"?: string | null,"actor_user_id"?: string | null,"at"?: string,"changed_fields"?: (string)[],"id"?: never,"new_values"?: Json | null,"old_values"?: Json | null,"reason_code"?: string | null,"record_id"?: string | null,"table_name"?: string,"via"?: string
                  }
                  Relationships: [
                    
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
                },"events": {
                  Row: {
                    "at": string,"barangay_id": string | null,"count": number,"id": number,"kind": string,"role": Database["public"]['Enums']["app_role"] | null,"skill_slug": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"barangay_id"?: string | null,"count"?: number,"id"?: never,"kind": string,"role"?: Database["public"]['Enums']["app_role"] | null,"skill_slug"?: string | null
                  }
                  Update: {
                    "at"?: string,"barangay_id"?: string | null,"count"?: number,"id"?: never,"kind"?: string,"role"?: Database["public"]['Enums']["app_role"] | null,"skill_slug"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_barangay_id_fkey"
      columns: ["barangay_id"]
isOneToOne: false
      referencedRelation: "barangays"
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
                    "granted_at": string,"granted_by": string | null,"id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"id"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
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
            "admin_list_barangays":
{ Args: { "p_city_code"?: string,"p_page"?: number,"p_province_code"?: string,"p_search"?: string }; Returns: {
              "barangay_id": string,"barangay_name": string,"city_name": string,"is_test": boolean,"province_name": string,"total_count": number
            }[]
                           },
"cleanup_daily":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            "app_role": "user"|"worker"|"helpdesk"|"admin","city_kind": "city"|"municipality","user_status": "active"|"disabled"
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
            "app_role": ["user", "worker", "helpdesk", "admin"],"city_kind": ["city", "municipality"],"user_status": ["active", "disabled"]
          }
        }
} as const
