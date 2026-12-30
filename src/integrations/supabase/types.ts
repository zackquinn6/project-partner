export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      admin_sensitive_data_access: {
        Row: {
          access_type: string
          accessed_table: string
          accessed_user_id: string | null
          admin_user_id: string
          created_at: string
          data_fields_accessed: string[] | null
          id: string
          ip_address: unknown
          justification: string | null
          session_id: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          access_type: string
          accessed_table: string
          accessed_user_id?: string | null
          admin_user_id: string
          created_at?: string
          data_fields_accessed?: string[] | null
          id?: string
          ip_address?: unknown
          justification?: string | null
          session_id?: string | null
          user_agent?: string | null
        }
        Update: {
          access_type?: string
          accessed_table?: string
          accessed_user_id?: string | null
          admin_user_id?: string
          created_at?: string
          data_fields_accessed?: string[] | null
          id?: string
          ip_address?: unknown
          justification?: string | null
          session_id?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      admin_sessions: {
        Row: {
          admin_user_id: string
          created_at: string
          id: string
          ip_address: unknown
          is_active: boolean | null
          sensitive_data_accessed: boolean | null
          session_end: string | null
          session_start: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_user_id: string
          created_at?: string
          id?: string
          ip_address?: unknown
          is_active?: boolean | null
          sensitive_data_accessed?: boolean | null
          session_end?: string | null
          session_start?: string
          user_agent?: string | null
        }
        Update: {
          admin_user_id?: string
          created_at?: string
          id?: string
          ip_address?: unknown
          is_active?: boolean | null
          sensitive_data_accessed?: boolean | null
          session_end?: string | null
          session_start?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      after_action_reviews: {
        Row: {
          changes: string
          created_at: string
          experience: string
          id: string
          intent: string
          learning_tags: string[]
          project_run_id: string
          reasons: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          changes?: string
          created_at?: string
          experience?: string
          id?: string
          intent?: string
          learning_tags?: string[]
          project_run_id: string
          reasons?: string
          updated_at?: string
        }
        Update: {
          changes?: string
          created_at?: string
          experience?: string
          id?: string
          intent?: string
          learning_tags?: string[]
          project_run_id?: string
          reasons?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "after_action_reviews_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agreement_templates: {
        Row: {
          body: string
          created_at: string
          id: string
          type: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          type: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          type?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_repair_analyses: {
        Row: {
          action_plan: string | null
          analysis_result: Json | null
          created_at: string
          difficulty_level: string | null
          estimated_cost_range: string | null
          estimated_time: string | null
          id: string
          issue_category: string | null
          photos: NonNullable<Json>
          recommended_materials: Json | null
          recommended_tools: Json | null
          root_cause_analysis: string | null
          severity_level: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_plan?: string | null
          analysis_result?: Json | null
          created_at?: string
          difficulty_level?: string | null
          estimated_cost_range?: string | null
          estimated_time?: string | null
          id?: string
          issue_category?: string | null
          photos?: NonNullable<Json>
          recommended_materials?: Json | null
          recommended_tools?: Json | null
          root_cause_analysis?: string | null
          severity_level?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          action_plan?: string | null
          analysis_result?: Json | null
          created_at?: string
          difficulty_level?: string | null
          estimated_cost_range?: string | null
          estimated_time?: string | null
          id?: string
          issue_category?: string | null
          photos?: NonNullable<Json>
          recommended_materials?: Json | null
          recommended_tools?: Json | null
          root_cause_analysis?: string | null
          severity_level?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_overrides: {
        Row: {
          app_id: string
          app_name: string
          created_at: string
          description: string | null
          display_order: number
          icon: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          app_id: string
          app_name: string
          created_at?: string
          description?: string | null
          display_order?: number
          icon?: string
          updated_at?: string
        }
        Update: {
          app_id?: string
          app_name?: string
          created_at?: string
          description?: string | null
          display_order?: number
          icon?: string
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          created_at: string | null
          id: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      communication_disruption_windows: {
        Row: {
          created_at: string
          disruption_type: string
          id: string
          linked_risk_id: string | null
          notes: string | null
          notified_at: string | null
          plan_id: string
          schedule_event_id: string | null
          window_end: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disruption_type: string
          id?: string
          linked_risk_id?: string | null
          notes?: string | null
          notified_at?: string | null
          plan_id: string
          schedule_event_id?: string | null
          window_end: string
          window_start: string
        }
        Update: {
          created_at?: string
          disruption_type?: string
          id?: string
          linked_risk_id?: string | null
          notes?: string | null
          notified_at?: string | null
          plan_id?: string
          schedule_event_id?: string | null
          window_end?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_disruption_windows_linked_risk_id_fkey"
            columns: ["linked_risk_id"]
            isOneToOne: false
            referencedRelation: "project_run_risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_disruption_windows_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_outbound_log: {
        Row: {
          body_text: string
          channel: string
          created_by_user_id: string
          id: string
          plan_id: string
          project_run_id: string
          recipient_email: string | null
          sent_at: string
          stakeholder_id: string | null
          subject: string
          template_key: string
        }
        ComputedFields: never
        Insert: {
          body_text: string
          channel: string
          created_by_user_id: string
          id?: string
          plan_id: string
          project_run_id: string
          recipient_email?: string | null
          sent_at?: string
          stakeholder_id?: string | null
          subject: string
          template_key: string
        }
        Update: {
          body_text?: string
          channel?: string
          created_by_user_id?: string
          id?: string
          plan_id?: string
          project_run_id?: string
          recipient_email?: string | null
          sent_at?: string
          stakeholder_id?: string | null
          subject?: string
          template_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_outbound_log_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_outbound_log_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_outbound_log_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "communication_stakeholders"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_risk_shares: {
        Row: {
          created_at: string
          id: string
          plan_id: string
          risk_id: string
          share_level: string
          shared_at: string | null
          stakeholder_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          plan_id: string
          risk_id: string
          share_level?: string
          shared_at?: string | null
          stakeholder_id: string
        }
        Update: {
          created_at?: string
          id?: string
          plan_id?: string
          risk_id?: string
          share_level?: string
          shared_at?: string | null
          stakeholder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_risk_shares_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_risk_shares_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "project_run_risks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_risk_shares_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "communication_stakeholders"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_schedule_items: {
        Row: {
          cadence: string
          created_at: string
          id: string
          last_sent_at: string | null
          next_due_at: string | null
          plan_id: string
          stakeholder_id: string | null
          template_key: string
        }
        ComputedFields: never
        Insert: {
          cadence: string
          created_at?: string
          id?: string
          last_sent_at?: string | null
          next_due_at?: string | null
          plan_id: string
          stakeholder_id?: string | null
          template_key: string
        }
        Update: {
          cadence?: string
          created_at?: string
          id?: string
          last_sent_at?: string | null
          next_due_at?: string | null
          plan_id?: string
          stakeholder_id?: string | null
          template_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_schedule_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_schedule_items_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "communication_stakeholders"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_stakeholders: {
        Row: {
          concerns: string[]
          created_at: string
          delivery_method: string
          display_name: string
          email: string | null
          id: string
          plan_id: string
          preferred_frequency: string
          purpose: string
          role_label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          concerns?: string[]
          created_at?: string
          delivery_method: string
          display_name: string
          email?: string | null
          id?: string
          plan_id: string
          preferred_frequency: string
          purpose?: string
          role_label: string
          sort_order?: number
        }
        Update: {
          concerns?: string[]
          created_at?: string
          delivery_method?: string
          display_name?: string
          email?: string | null
          id?: string
          plan_id?: string
          preferred_frequency?: string
          purpose?: string
          role_label?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "communication_stakeholders_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_trigger_rules: {
        Row: {
          enabled: boolean
          id: string
          plan_id: string
          trigger_type: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: string
          plan_id: string
          trigger_type: string
        }
        Update: {
          enabled?: boolean
          id?: string
          plan_id?: string
          trigger_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_trigger_rules_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "project_communication_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_phase_assignments: {
        Row: {
          assigned_at: string | null
          contractor_id: string
          created_at: string
          id: string
          notes: string | null
          phase_id: string | null
          phase_name: string
          project_run_id: string
          proof_photo_ids: string[]
          signed_off_at: string | null
          signed_off_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          contractor_id: string
          created_at?: string
          id?: string
          notes?: string | null
          phase_id?: string | null
          phase_name: string
          project_run_id: string
          proof_photo_ids?: string[]
          signed_off_at?: string | null
          signed_off_by?: string | null
          updated_at?: string
        }
        Update: {
          assigned_at?: string | null
          contractor_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          phase_id?: string | null
          phase_name?: string
          project_run_id?: string
          proof_photo_ids?: string[]
          signed_off_at?: string | null
          signed_off_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_phase_assignments_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "user_contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_phase_assignments_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      core_item_attribute_definitions: {
        Row: {
          attribute_definitions: NonNullable<Json>
          core_item_id: string
          created_at: string
          item_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attribute_definitions: NonNullable<Json>
          core_item_id: string
          created_at?: string
          item_type: string
          updated_at?: string
        }
        Update: {
          attribute_definitions?: NonNullable<Json>
          core_item_id?: string
          created_at?: string
          item_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      coupon_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          days_to_add: number
          description: string | null
          expires_at: string | null
          id: string
          is_active: boolean | null
          max_redemptions: number | null
          times_redeemed: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          days_to_add: number
          description?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_redemptions?: number | null
          times_redeemed?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          days_to_add?: number
          description?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_redemptions?: number | null
          times_redeemed?: number | null
        }
        Relationships: []
      }
      coupon_redemptions: {
        Row: {
          coupon_id: string
          days_added: number
          id: string
          redeemed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          coupon_id: string
          days_added: number
          id?: string
          redeemed_at?: string
          user_id: string
        }
        Update: {
          coupon_id?: string
          days_added?: number
          id?: string
          redeemed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupon_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_tree_conditions: {
        Row: {
          condition_data: Json | null
          condition_type: string
          created_at: string
          id: string
          is_fallback: boolean | null
          next_operation_id: string | null
          operation_id: string
          priority: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          condition_data?: Json | null
          condition_type: string
          created_at?: string
          id?: string
          is_fallback?: boolean | null
          next_operation_id?: string | null
          operation_id: string
          priority?: number | null
          updated_at?: string
        }
        Update: {
          condition_data?: Json | null
          condition_type?: string
          created_at?: string
          id?: string
          is_fallback?: boolean | null
          next_operation_id?: string | null
          operation_id?: string
          priority?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_tree_conditions_next_operation_id_fkey"
            columns: ["next_operation_id"]
            isOneToOne: false
            referencedRelation: "decision_tree_operations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_tree_conditions_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "decision_tree_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_tree_execution_paths: {
        Row: {
          chosen_path: string | null
          created_at: string
          decision_data: Json | null
          decision_tree_id: string
          execution_status: string | null
          execution_timestamp: string | null
          id: string
          operation_id: string
          operation_name: string
          phase_name: string
          project_run_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chosen_path?: string | null
          created_at?: string
          decision_data?: Json | null
          decision_tree_id: string
          execution_status?: string | null
          execution_timestamp?: string | null
          id?: string
          operation_id: string
          operation_name: string
          phase_name: string
          project_run_id: string
          user_id: string
        }
        Update: {
          chosen_path?: string | null
          created_at?: string
          decision_data?: Json | null
          decision_tree_id?: string
          execution_status?: string | null
          execution_timestamp?: string | null
          id?: string
          operation_id?: string
          operation_name?: string
          phase_name?: string
          project_run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_tree_execution_paths_decision_tree_id_fkey"
            columns: ["decision_tree_id"]
            isOneToOne: false
            referencedRelation: "decision_trees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_tree_execution_paths_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "decision_tree_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_tree_operations: {
        Row: {
          condition_rules: Json | null
          created_at: string
          decision_tree_id: string
          dependencies: string[] | null
          display_order: number | null
          fallback_operation_id: string | null
          id: string
          is_optional: boolean | null
          notes: string | null
          operation_name: string
          operation_type: string
          parallel_group: string | null
          phase_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          condition_rules?: Json | null
          created_at?: string
          decision_tree_id: string
          dependencies?: string[] | null
          display_order?: number | null
          fallback_operation_id?: string | null
          id?: string
          is_optional?: boolean | null
          notes?: string | null
          operation_name: string
          operation_type: string
          parallel_group?: string | null
          phase_name: string
          updated_at?: string
        }
        Update: {
          condition_rules?: Json | null
          created_at?: string
          decision_tree_id?: string
          dependencies?: string[] | null
          display_order?: number | null
          fallback_operation_id?: string | null
          id?: string
          is_optional?: boolean | null
          notes?: string | null
          operation_name?: string
          operation_type?: string
          parallel_group?: string | null
          phase_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_tree_operations_decision_tree_id_fkey"
            columns: ["decision_tree_id"]
            isOneToOne: false
            referencedRelation: "decision_trees"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_trees: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          project_id: string
          updated_at: string
          version: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          project_id: string
          updated_at?: string
          version?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          project_id?: string
          updated_at?: string
          version?: number | null
        }
        Relationships: []
      }
      failed_login_attempts: {
        Row: {
          attempted_at: string
          created_at: string
          id: string
          ip_address: string | null
          user_agent: string | null
          user_email: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_email: string
        }
        Update: {
          attempted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          user_agent?: string | null
          user_email?: string
        }
        Relationships: []
      }
      feature_requests: {
        Row: {
          admin_notes: string | null
          admin_response: string | null
          category: string | null
          created_at: string
          description: string
          id: string
          priority_request: string | null
          roadmap_item_id: string | null
          status: string | null
          submitted_by: string | null
          title: string
          updated_at: string
          votes: number | null
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          admin_response?: string | null
          category?: string | null
          created_at?: string
          description: string
          id?: string
          priority_request?: string | null
          roadmap_item_id?: string | null
          status?: string | null
          submitted_by?: string | null
          title: string
          updated_at?: string
          votes?: number | null
        }
        Update: {
          admin_notes?: string | null
          admin_response?: string | null
          category?: string | null
          created_at?: string
          description?: string
          id?: string
          priority_request?: string | null
          roadmap_item_id?: string | null
          status?: string | null
          submitted_by?: string | null
          title?: string
          updated_at?: string
          votes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "feature_requests_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "feature_roadmap"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_roadmap: {
        Row: {
          category: string | null
          completion_date: string | null
          created_at: string
          created_by: string | null
          description: string | null
          display_order: number | null
          id: string
          priority: string | null
          status: string | null
          target_date: string | null
          title: string
          updated_at: string
          votes: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          completion_date?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          priority?: string | null
          status?: string | null
          target_date?: string | null
          title: string
          updated_at?: string
          votes?: number | null
        }
        Update: {
          category?: string | null
          completion_date?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          priority?: string | null
          status?: string | null
          target_date?: string | null
          title?: string
          updated_at?: string
          votes?: number | null
        }
        Relationships: []
      }
      feedback: {
        Row: {
          actioned_at: string | null
          actioned_by: string | null
          admin_notes: string | null
          category: string
          created_at: string
          id: string
          message: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          actioned_at?: string | null
          actioned_by?: string | null
          admin_notes?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          actioned_at?: string | null
          actioned_by?: string | null
          admin_notes?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      help_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          model: string | null
          photo_paths: string[]
          role: string
          safety_flags: NonNullable<Json>
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          model?: string | null
          photo_paths?: string[]
          role: string
          safety_flags?: NonNullable<Json>
          thread_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          model?: string | null
          photo_paths?: string[]
          role?: string
          safety_flags?: NonNullable<Json>
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "help_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "help_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      help_threads: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          phase_id: string | null
          phase_name: string | null
          project_run_id: string | null
          status: string
          step_id: string | null
          step_title: string | null
          template_family: string
          template_project_id: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          phase_id?: string | null
          phase_name?: string | null
          project_run_id?: string | null
          status?: string
          step_id?: string | null
          step_title?: string | null
          template_family: string
          template_project_id?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          phase_id?: string | null
          phase_name?: string | null
          project_run_id?: string | null
          status?: string
          step_id?: string | null
          step_title?: string | null
          template_family?: string
          template_project_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "help_threads_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "help_threads_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      help_usage: {
        Row: {
          created_at: string
          id: string
          message_count: number
          period_end: string
          period_start: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_count?: number
          period_end: string
          period_start: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_count?: number
          period_end?: string
          period_start?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      home_details: {
        Row: {
          address: string | null
          appliances_systems: Json | null
          bathrooms: number | null
          bedrooms: number | null
          build_year: string | null
          city: string | null
          climate_region: string | null
          created_at: string
          exterior_type: string | null
          foundation_type: string | null
          heating_cooling_systems: Json | null
          home_id: string
          home_ownership: string | null
          home_type: string | null
          home_year: number | null
          hot_water_system: string | null
          id: string
          last_synced_at: string | null
          lawn_landscape_choice: string | null
          purchase_date: string | null
          roof_type: string | null
          sprinkler_system: boolean | null
          square_footage: number | null
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          appliances_systems?: Json | null
          bathrooms?: number | null
          bedrooms?: number | null
          build_year?: string | null
          city?: string | null
          climate_region?: string | null
          created_at?: string
          exterior_type?: string | null
          foundation_type?: string | null
          heating_cooling_systems?: Json | null
          home_id: string
          home_ownership?: string | null
          home_type?: string | null
          home_year?: number | null
          hot_water_system?: string | null
          id?: string
          last_synced_at?: string | null
          lawn_landscape_choice?: string | null
          purchase_date?: string | null
          roof_type?: string | null
          sprinkler_system?: boolean | null
          square_footage?: number | null
          state?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          appliances_systems?: Json | null
          bathrooms?: number | null
          bedrooms?: number | null
          build_year?: string | null
          city?: string | null
          climate_region?: string | null
          created_at?: string
          exterior_type?: string | null
          foundation_type?: string | null
          heating_cooling_systems?: Json | null
          home_id?: string
          home_ownership?: string | null
          home_type?: string | null
          home_year?: number | null
          hot_water_system?: string | null
          id?: string
          last_synced_at?: string | null
          lawn_landscape_choice?: string | null
          purchase_date?: string | null
          roof_type?: string | null
          sprinkler_system?: boolean | null
          square_footage?: number | null
          state?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_details_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: true
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      home_risk_mitigations: {
        Row: {
          created_at: string
          home_id: string
          id: string
          is_mitigated: boolean
          mitigation_notes: string | null
          risk_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          home_id: string
          id?: string
          is_mitigated?: boolean
          mitigation_notes?: string | null
          risk_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          home_id?: string
          id?: string
          is_mitigated?: boolean
          mitigation_notes?: string | null
          risk_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_risk_mitigations_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_risk_mitigations_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "homes_risks"
            referencedColumns: ["id"]
          },
        ]
      }
      home_risks: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          end_year: number | null
          id: string
          material_name: string
          risk_level: string
          start_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_year?: number | null
          id?: string
          material_name: string
          risk_level: string
          start_year: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_year?: number | null
          id?: string
          material_name?: string
          risk_level?: string
          start_year?: number
          updated_at?: string
        }
        Relationships: []
      }
      home_spaces: {
        Row: {
          created_at: string
          floor_plan_image_url: string | null
          home_id: string
          id: string
          notes: string | null
          space_name: string
          space_type: string | null
          square_footage: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          floor_plan_image_url?: string | null
          home_id: string
          id?: string
          notes?: string | null
          space_name: string
          space_type?: string | null
          square_footage?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          floor_plan_image_url?: string | null
          home_id?: string
          id?: string
          notes?: string | null
          space_name?: string
          space_type?: string | null
          square_footage?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_spaces_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      home_task_assignments: {
        Row: {
          created_at: string
          id: string
          person_id: string
          scheduled_date: string
          scheduled_hours: number | null
          subtask_id: string | null
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          person_id: string
          scheduled_date: string
          scheduled_hours?: number | null
          subtask_id?: string | null
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          person_id?: string
          scheduled_date?: string
          scheduled_hours?: number | null
          subtask_id?: string | null
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_task_assignments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "home_task_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_assignments_subtask_id_fkey"
            columns: ["subtask_id"]
            isOneToOne: false
            referencedRelation: "home_task_subtasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "home_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      home_task_people: {
        Row: {
          availability_end_date: string | null
          availability_mode: string | null
          availability_start_date: string | null
          available_days: string[] | null
          available_hours: number | null
          consecutive_days: number | null
          created_at: string
          diy_level: string | null
          email: string | null
          home_id: string | null
          hourly_rate: number | null
          id: string
          name: string
          not_available_dates: string[] | null
          phone: string | null
          specific_dates: string[] | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          availability_end_date?: string | null
          availability_mode?: string | null
          availability_start_date?: string | null
          available_days?: string[] | null
          available_hours?: number | null
          consecutive_days?: number | null
          created_at?: string
          diy_level?: string | null
          email?: string | null
          home_id?: string | null
          hourly_rate?: number | null
          id?: string
          name: string
          not_available_dates?: string[] | null
          phone?: string | null
          specific_dates?: string[] | null
          updated_at?: string
          user_id: string
        }
        Update: {
          availability_end_date?: string | null
          availability_mode?: string | null
          availability_start_date?: string | null
          available_days?: string[] | null
          available_hours?: number | null
          consecutive_days?: number | null
          created_at?: string
          diy_level?: string | null
          email?: string | null
          home_id?: string | null
          hourly_rate?: number | null
          id?: string
          name?: string
          not_available_dates?: string[] | null
          phone?: string | null
          specific_dates?: string[] | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_task_people_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
        ]
      }
      home_task_schedules: {
        Row: {
          assignments_count: number | null
          created_at: string
          generated_at: string | null
          home_id: string | null
          id: string
          schedule_data: Json | null
          start_date: string
          unassigned: Json | null
          updated_at: string
          user_id: string
          warnings: Json | null
        }
        ComputedFields: never
        Insert: {
          assignments_count?: number | null
          created_at?: string
          generated_at?: string | null
          home_id?: string | null
          id?: string
          schedule_data?: Json | null
          start_date: string
          unassigned?: Json | null
          updated_at?: string
          user_id: string
          warnings?: Json | null
        }
        Update: {
          assignments_count?: number | null
          created_at?: string
          generated_at?: string | null
          home_id?: string | null
          id?: string
          schedule_data?: Json | null
          start_date?: string
          unassigned?: Json | null
          updated_at?: string
          user_id?: string
          warnings?: Json | null
        }
        Relationships: []
      }
      home_task_subtasks: {
        Row: {
          assigned_person_id: string | null
          completed: boolean | null
          created_at: string
          diy_level: string | null
          estimated_hours: number | null
          id: string
          order_index: number | null
          task_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_person_id?: string | null
          completed?: boolean | null
          created_at?: string
          diy_level?: string | null
          estimated_hours?: number | null
          id?: string
          order_index?: number | null
          task_id: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_person_id?: string | null
          completed?: boolean | null
          created_at?: string
          diy_level?: string | null
          estimated_hours?: number | null
          id?: string
          order_index?: number | null
          task_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_task_subtasks_assigned_person_id_fkey"
            columns: ["assigned_person_id"]
            isOneToOne: false
            referencedRelation: "home_task_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_subtasks_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "home_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      home_tasks: {
        Row: {
          created_at: string
          description: string | null
          diy_level: string | null
          due_date: string | null
          home_id: string | null
          id: string
          notes: string | null
          ordered: boolean | null
          priority: string | null
          project_run_id: string | null
          status: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          diy_level?: string | null
          due_date?: string | null
          home_id?: string | null
          id?: string
          notes?: string | null
          ordered?: boolean | null
          priority?: string | null
          project_run_id?: string | null
          status?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          diy_level?: string | null
          due_date?: string | null
          home_id?: string | null
          id?: string
          notes?: string | null
          ordered?: boolean | null
          priority?: string | null
          project_run_id?: string | null
          status?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_tasks_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_tasks_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      homes: {
        Row: {
          created_at: string
          id: string
          is_primary: boolean | null
          name: string
          notes: string | null
          photos: string[] | null
          updated_at: string
          user_id: string
          ZIP_code: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_primary?: boolean | null
          name: string
          notes?: string | null
          photos?: string[] | null
          updated_at?: string
          user_id: string
          ZIP_code?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_primary?: boolean | null
          name?: string
          notes?: string | null
          photos?: string[] | null
          updated_at?: string
          user_id?: string
          ZIP_code?: string | null
        }
        Relationships: []
      }
      homes_risks: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          end_year: number | null
          id: string
          material_name: string
          risk_level: string
          start_year: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_year?: number | null
          id?: string
          material_name: string
          risk_level: string
          start_year: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_year?: number | null
          id?: string
          material_name?: string
          risk_level?: string
          start_year?: number
          updated_at?: string
        }
        Relationships: []
      }
      learning_proposals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          payload: NonNullable<Json>
          proposal_kind: string
          sample_size: number
          sok_level: string
          status: string
          template_project_id: string
          template_step_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          proposal_kind: string
          sample_size?: number
          sok_level?: string
          status?: string
          template_project_id: string
          template_step_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          proposal_kind?: string
          sample_size?: number
          sok_level?: string
          status?: string
          template_project_id?: string
          template_step_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tile_learning_proposals_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_completions: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          notes: string | null
          photo_url: string | null
          scheduled_due_date: string | null
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          photo_url?: string | null
          scheduled_due_date?: string | null
          task_id: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          photo_url?: string | null
          scheduled_due_date?: string | null
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_completions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "user_maintenance_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_notification_settings: {
        Row: {
          created_at: string
          email_address: string | null
          email_enabled: boolean | null
          id: string
          last_reminder_sent_at: string | null
          max_reminder_frequency: string
          notify_due_date: boolean | null
          notify_monthly: boolean | null
          notify_weekly: boolean | null
          phone_number: string | null
          sms_enabled: boolean | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_address?: string | null
          email_enabled?: boolean | null
          id?: string
          last_reminder_sent_at?: string | null
          max_reminder_frequency?: string
          notify_due_date?: boolean | null
          notify_monthly?: boolean | null
          notify_weekly?: boolean | null
          phone_number?: string | null
          sms_enabled?: boolean | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_address?: string | null
          email_enabled?: boolean | null
          id?: string
          last_reminder_sent_at?: string | null
          max_reminder_frequency?: string
          notify_due_date?: boolean | null
          notify_monthly?: boolean | null
          notify_weekly?: boolean | null
          phone_number?: string | null
          sms_enabled?: boolean | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      maintenance_templates: {
        Row: {
          benefits_of_maintenance: string | null
          category: string | null
          created_at: string
          created_by: string | null
          criticality: number | null
          description: string | null
          frequency_days: number
          id: string
          instructions: string | null
          photo_url: string | null
          repair_cost_savings: string | null
          risks_of_skipping: string | null
          schedule_type: string
          season_intent: string | null
          summary: string | null
          title: string
          typical_season: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          benefits_of_maintenance?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          criticality?: number | null
          description?: string | null
          frequency_days: number
          id?: string
          instructions?: string | null
          photo_url?: string | null
          repair_cost_savings?: string | null
          risks_of_skipping?: string | null
          schedule_type?: string
          season_intent?: string | null
          summary?: string | null
          title: string
          typical_season?: string | null
          updated_at?: string
        }
        Update: {
          benefits_of_maintenance?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          criticality?: number | null
          description?: string | null
          frequency_days?: number
          id?: string
          instructions?: string | null
          photo_url?: string | null
          repair_cost_savings?: string | null
          risks_of_skipping?: string | null
          schedule_type?: string
          season_intent?: string | null
          summary?: string | null
          title?: string
          typical_season?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      materials: {
        Row: {
          alternates: string | null
          avg_cost_per_unit: number | null
          category: string | null
          coverage_per_unit: number | null
          coverage_unit: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          name_key: string
          notes: string | null
          pack_size: number | null
          photo_url: string | null
          public_key: string
          supplier_link: string | null
          unit: string | null
          unit_size: string | null
          updated_at: string
          waste_factor: number | null
        }
        ComputedFields: never
        Insert: {
          alternates?: string | null
          avg_cost_per_unit?: number | null
          category?: string | null
          coverage_per_unit?: number | null
          coverage_unit?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          name_key: string
          notes?: string | null
          pack_size?: number | null
          photo_url?: string | null
          public_key: string
          supplier_link?: string | null
          unit?: string | null
          unit_size?: string | null
          updated_at?: string
          waste_factor?: number | null
        }
        Update: {
          alternates?: string | null
          avg_cost_per_unit?: number | null
          category?: string | null
          coverage_per_unit?: number | null
          coverage_unit?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          name_key?: string
          notes?: string | null
          pack_size?: number | null
          photo_url?: string | null
          public_key?: string
          supplier_link?: string | null
          unit?: string | null
          unit_size?: string | null
          updated_at?: string
          waste_factor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      materials_variants: {
        Row: {
          attribute_definitions: NonNullable<Json>
          attributes: NonNullable<Json>
          coverage_per_unit: number | null
          coverage_unit: string | null
          created_at: string
          description: string | null
          id: string
          material_id: string
          name: string
          pack_size: number | null
          photo_url: string | null
          public_key: string | null
          sku: string | null
          updated_at: string
          waste_factor: number | null
        }
        ComputedFields: never
        Insert: {
          attribute_definitions?: NonNullable<Json>
          attributes?: NonNullable<Json>
          coverage_per_unit?: number | null
          coverage_unit?: string | null
          created_at?: string
          description?: string | null
          id?: string
          material_id: string
          name: string
          pack_size?: number | null
          photo_url?: string | null
          public_key?: string | null
          sku?: string | null
          updated_at?: string
          waste_factor?: number | null
        }
        Update: {
          attribute_definitions?: NonNullable<Json>
          attributes?: NonNullable<Json>
          coverage_per_unit?: number | null
          coverage_unit?: string | null
          created_at?: string
          description?: string | null
          id?: string
          material_id?: string
          name?: string
          pack_size?: number | null
          photo_url?: string | null
          public_key?: string | null
          sku?: string | null
          updated_at?: string
          waste_factor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_variants_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_variants_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      membership_status: {
        Row: {
          created_at: string
          id: string
          last_trial_notification_date: string | null
          member_status: boolean
          membership_end_date: string | null
          membership_start_date: string | null
          trial_end_date: string | null
          trial_extended_by: number | null
          trial_start_date: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_trial_notification_date?: string | null
          member_status?: boolean
          membership_end_date?: string | null
          membership_start_date?: string | null
          trial_end_date?: string | null
          trial_extended_by?: number | null
          trial_start_date?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_trial_notification_date?: string | null
          member_status?: boolean
          membership_end_date?: string | null
          membership_start_date?: string | null
          trial_end_date?: string | null
          trial_extended_by?: number | null
          trial_start_date?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "user_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          metadata: Json | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      operation_step_skills: {
        Row: {
          created_at: string
          id: string
          importance: string
          minimum_proficiency_hint: number | null
          operation_step_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          importance?: string
          minimum_proficiency_hint?: number | null
          operation_step_id: string
          skill_id: string
        }
        Update: {
          created_at?: string
          id?: string
          importance?: string
          minimum_proficiency_hint?: number | null
          operation_step_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_step_skills_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operation_step_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      operation_steps: {
        Row: {
          allow_content_edit: boolean | null
          apps: Json | null
          created_at: string
          description: string | null
          display_order: number
          flow_type: string | null
          id: string
          last_chance_to_fix: boolean
          materials: Json | null
          min_quality_goal: string | null
          number_of_workers: number | null
          operation_id: string
          outputs: Json | null
          process_variables: Json | null
          repeats_operation_step_id: string | null
          skill_level: string | null
          step_title: string
          step_type: string | null
          structure_key: string
          time_estimate_high: number | null
          time_estimate_low: number | null
          time_estimate_med: number | null
          tools: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_content_edit?: boolean | null
          apps?: Json | null
          created_at?: string
          description?: string | null
          display_order?: number
          flow_type?: string | null
          id?: string
          last_chance_to_fix?: boolean
          materials?: Json | null
          min_quality_goal?: string | null
          number_of_workers?: number | null
          operation_id: string
          outputs?: Json | null
          process_variables?: Json | null
          repeats_operation_step_id?: string | null
          skill_level?: string | null
          step_title: string
          step_type?: string | null
          structure_key: string
          time_estimate_high?: number | null
          time_estimate_low?: number | null
          time_estimate_med?: number | null
          tools?: Json | null
          updated_at?: string
        }
        Update: {
          allow_content_edit?: boolean | null
          apps?: Json | null
          created_at?: string
          description?: string | null
          display_order?: number
          flow_type?: string | null
          id?: string
          last_chance_to_fix?: boolean
          materials?: Json | null
          min_quality_goal?: string | null
          number_of_workers?: number | null
          operation_id?: string
          outputs?: Json | null
          process_variables?: Json | null
          repeats_operation_step_id?: string | null
          skill_level?: string | null
          step_title?: string
          step_type?: string | null
          structure_key?: string
          time_estimate_high?: number | null
          time_estimate_low?: number | null
          time_estimate_med?: number | null
          tools?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_steps_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "phase_operations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operation_steps_repeats_operation_step_id_fkey"
            columns: ["repeats_operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_action_items: {
        Row: {
          completion_notes: string | null
          created_at: string
          failure_mode_id: string
          id: string
          recommended_action: string
          responsible_person: string | null
          status: string
          target_completion_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completion_notes?: string | null
          created_at?: string
          failure_mode_id: string
          id?: string
          recommended_action?: string
          responsible_person?: string | null
          status?: string
          target_completion_date?: string | null
          updated_at?: string
        }
        Update: {
          completion_notes?: string | null
          created_at?: string
          failure_mode_id?: string
          id?: string
          recommended_action?: string
          responsible_person?: string | null
          status?: string
          target_completion_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_action_items_failure_mode_id_fkey"
            columns: ["failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_action_priority_rules: {
        Row: {
          action_priority: string
          created_at: string
          detection_max: number
          detection_min: number
          dimension: string
          id: string
          occurrence_max: number
          occurrence_min: number
          severity_max: number
          severity_min: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_priority: string
          created_at?: string
          detection_max: number
          detection_min: number
          dimension: string
          id?: string
          occurrence_max: number
          occurrence_min: number
          severity_max: number
          severity_min: number
          updated_at?: string
        }
        Update: {
          action_priority?: string
          created_at?: string
          detection_max?: number
          detection_min?: number
          dimension?: string
          id?: string
          occurrence_max?: number
          occurrence_min?: number
          severity_max?: number
          severity_min?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_action_priority_rules_action_priority_fkey"
            columns: ["action_priority"]
            isOneToOne: false
            referencedRelation: "risk_action_priority_labels"
            referencedColumns: ["action_priority"]
          },
        ]
      }
      pfmea_controls: {
        Row: {
          cause_id: string | null
          control_description: string
          control_strength: string | null
          control_type: string
          created_at: string
          detection_score: number | null
          failure_mode_id: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cause_id?: string | null
          control_description?: string
          control_strength?: string | null
          control_type: string
          created_at?: string
          detection_score?: number | null
          failure_mode_id?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          cause_id?: string | null
          control_description?: string
          control_strength?: string | null
          control_type?: string
          created_at?: string
          detection_score?: number | null
          failure_mode_id?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_controls_cause_id_fkey"
            columns: ["cause_id"]
            isOneToOne: false
            referencedRelation: "pfmea_potential_causes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pfmea_controls_failure_mode_id_fkey"
            columns: ["failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_failure_modes: {
        Row: {
          created_at: string
          failure_mode: string
          id: string
          operation_step_id: string
          project_id: string
          requirement_id: string
          severity_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failure_mode: string
          id?: string
          operation_step_id: string
          project_id: string
          requirement_id: string
          severity_score?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          failure_mode?: string
          id?: string
          operation_step_id?: string
          project_id?: string
          requirement_id?: string
          severity_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_failure_modes_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pfmea_failure_modes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pfmea_failure_modes_requirement_id_fkey"
            columns: ["requirement_id"]
            isOneToOne: false
            referencedRelation: "pfmea_requirements"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_potential_causes: {
        Row: {
          cause_description: string
          created_at: string
          failure_mode_id: string
          id: string
          implicated_item_id: string | null
          implicated_item_kind:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          occurrence_driver: string | null
          occurrence_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cause_description?: string
          created_at?: string
          failure_mode_id: string
          id?: string
          implicated_item_id?: string | null
          implicated_item_kind?:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          occurrence_driver?: string | null
          occurrence_score?: number | null
          updated_at?: string
        }
        Update: {
          cause_description?: string
          created_at?: string
          failure_mode_id?: string
          id?: string
          implicated_item_id?: string | null
          implicated_item_kind?:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          occurrence_driver?: string | null
          occurrence_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_potential_causes_failure_mode_id_fkey"
            columns: ["failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pfmea_potential_causes_occurrence_driver_fkey"
            columns: ["occurrence_driver"]
            isOneToOne: false
            referencedRelation: "risk_occurrence_drivers"
            referencedColumns: ["driver"]
          },
        ]
      }
      pfmea_potential_effects: {
        Row: {
          created_at: string
          effect_description: string
          failure_mode_id: string
          id: string
          severity_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effect_description?: string
          failure_mode_id: string
          id?: string
          severity_score?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          effect_description?: string
          failure_mode_id?: string
          id?: string
          severity_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_potential_effects_failure_mode_id_fkey"
            columns: ["failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_requirements: {
        Row: {
          created_at: string
          display_order: number
          id: string
          operation_step_id: string
          output_id: string | null
          project_id: string
          requirement_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          operation_step_id: string
          output_id?: string | null
          project_id: string
          requirement_text: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          operation_step_id?: string
          output_id?: string | null
          project_id?: string
          requirement_text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pfmea_requirements_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pfmea_requirements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      pfmea_scoring: {
        Row: {
          cause_detection: string | null
          created_at: string
          criterion_type: string
          detection_method_guidance: string | null
          dimension: string
          failure_mode_detection: string | null
          id: string
          mistake_proofing_requirement: string | null
          occurrence_frequency_scale: string | null
          occurrence_time_scale: string | null
          prevention_control_examples: string | null
          process_effects: string | null
          process_examples: string | null
          quality_effects: string | null
          quality_examples: string | null
          score: number
          typical_detection_note: string | null
          typical_occurrence_note: string | null
        }
        ComputedFields: never
        Insert: {
          cause_detection?: string | null
          created_at?: string
          criterion_type: string
          detection_method_guidance?: string | null
          dimension: string
          failure_mode_detection?: string | null
          id?: string
          mistake_proofing_requirement?: string | null
          occurrence_frequency_scale?: string | null
          occurrence_time_scale?: string | null
          prevention_control_examples?: string | null
          process_effects?: string | null
          process_examples?: string | null
          quality_effects?: string | null
          quality_examples?: string | null
          score: number
          typical_detection_note?: string | null
          typical_occurrence_note?: string | null
        }
        Update: {
          cause_detection?: string | null
          created_at?: string
          criterion_type?: string
          detection_method_guidance?: string | null
          dimension?: string
          failure_mode_detection?: string | null
          id?: string
          mistake_proofing_requirement?: string | null
          occurrence_frequency_scale?: string | null
          occurrence_time_scale?: string | null
          prevention_control_examples?: string | null
          process_effects?: string | null
          process_examples?: string | null
          quality_effects?: string | null
          quality_examples?: string | null
          score?: number
          typical_detection_note?: string | null
          typical_occurrence_note?: string | null
        }
        Relationships: []
      }
      phase_operations: {
        Row: {
          created_at: string
          display_order: number
          estimated_time: string | null
          flow_type: string | null
          id: string
          min_quality_goal: string | null
          operation_description: string | null
          operation_name: string
          phase_id: string
          structure_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          estimated_time?: string | null
          flow_type?: string | null
          id?: string
          min_quality_goal?: string | null
          operation_description?: string | null
          operation_name: string
          phase_id: string
          structure_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          estimated_time?: string | null
          flow_type?: string | null
          id?: string
          min_quality_goal?: string | null
          operation_description?: string | null
          operation_name?: string
          phase_id?: string
          structure_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "phase_operations_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "project_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_notification_settings: {
        Row: {
          created_at: string
          daily_notification_local_time: string | null
          email_address: string | null
          email_enabled: boolean
          id: string
          last_daily_task_digest_for_local_date: string | null
          notify_daily_celebrations: boolean
          notify_daily_task_status: boolean
          notify_weekly_budget: boolean
          phone_number: string | null
          sms_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_notification_local_time?: string | null
          email_address?: string | null
          email_enabled?: boolean
          id?: string
          last_daily_task_digest_for_local_date?: string | null
          notify_daily_celebrations?: boolean
          notify_daily_task_status?: boolean
          notify_weekly_budget?: boolean
          phone_number?: string | null
          sms_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_notification_local_time?: string | null
          email_address?: string | null
          email_enabled?: boolean
          id?: string
          last_daily_task_digest_for_local_date?: string | null
          notify_daily_celebrations?: boolean
          notify_daily_task_status?: boolean
          notify_weekly_budget?: boolean
          phone_number?: string | null
          sms_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_assumptions: {
        Row: {
          branch_operation_id: string | null
          category: string
          check_operation_step_id: string | null
          check_output_id: string | null
          created_at: string
          display_order: number
          excluded_statement: string | null
          handling: string
          id: string
          project_id: string
          protected_goals: string[]
          statement: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_operation_id?: string | null
          category: string
          check_operation_step_id?: string | null
          check_output_id?: string | null
          created_at?: string
          display_order: number
          excluded_statement?: string | null
          handling: string
          id?: string
          project_id: string
          protected_goals: string[]
          statement: string
          updated_at?: string
        }
        Update: {
          branch_operation_id?: string | null
          category?: string
          check_operation_step_id?: string | null
          check_output_id?: string | null
          created_at?: string
          display_order?: number
          excluded_statement?: string | null
          handling?: string
          id?: string
          project_id?: string
          protected_goals?: string[]
          statement?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assumptions_branch_operation_id_fkey"
            columns: ["branch_operation_id"]
            isOneToOne: false
            referencedRelation: "phase_operations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assumptions_check_operation_step_id_fkey"
            columns: ["check_operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assumptions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_budget_lines: {
        Row: {
          base_quantity: number
          category: string
          cost_unit: string
          created_at: string
          display_order: number
          id: string
          line_description: string | null
          line_title: string
          material_id: string | null
          phase_id: string | null
          project_id: string
          quantity_per_scaling_unit: number
          scales_with_project: boolean
          section_label: string | null
          unit_cost_economy: number
          unit_cost_max: number
          unit_cost_mid: number
          unit_cost_min: number
          unit_cost_premium: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_quantity?: number
          category?: string
          cost_unit?: string
          created_at?: string
          display_order?: number
          id?: string
          line_description?: string | null
          line_title: string
          material_id?: string | null
          phase_id?: string | null
          project_id: string
          quantity_per_scaling_unit?: number
          scales_with_project?: boolean
          section_label?: string | null
          unit_cost_economy?: number
          unit_cost_max?: number
          unit_cost_mid?: number
          unit_cost_min?: number
          unit_cost_premium?: number
          updated_at?: string
        }
        Update: {
          base_quantity?: number
          category?: string
          cost_unit?: string
          created_at?: string
          display_order?: number
          id?: string
          line_description?: string | null
          line_title?: string
          material_id?: string | null
          phase_id?: string | null
          project_id?: string
          quantity_per_scaling_unit?: number
          scales_with_project?: boolean
          section_label?: string | null
          unit_cost_economy?: number
          unit_cost_max?: number
          unit_cost_mid?: number
          unit_cost_min?: number
          unit_cost_premium?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_budget_lines_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_categories: {
        Row: {
          created_at: string
          name: string
          public_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          public_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          name?: string
          public_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_categories_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: true
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      project_communication_plans: {
        Row: {
          communication_mode: string
          created_at: string
          enabled: boolean
          id: string
          project_run_id: string
          sms_early_access_opt_in: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          communication_mode?: string
          created_at?: string
          enabled?: boolean
          id?: string
          project_run_id: string
          sms_early_access_opt_in?: boolean
          updated_at?: string
        }
        Update: {
          communication_mode?: string
          created_at?: string
          enabled?: boolean
          id?: string
          project_run_id?: string
          sms_early_access_opt_in?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_communication_plans_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: true
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_family_tools: {
        Row: {
          family_key: string
          role: string
          source: string
          term_key: string
        }
        ComputedFields: never
        Insert: {
          family_key: string
          role: string
          source: string
          term_key: string
        }
        Update: {
          family_key?: string
          role?: string
          source?: string
          term_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_family_tools_family_key_fkey"
            columns: ["family_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
          {
            foreignKeyName: "project_family_tools_term_key_fkey"
            columns: ["term_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      project_hidden_operations: {
        Row: {
          created_at: string
          project_id: string
          source_operation_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          project_id: string
          source_operation_id: string
        }
        Update: {
          created_at?: string
          project_id?: string
          source_operation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_hidden_operations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_hidden_operations_source_operation_id_fkey"
            columns: ["source_operation_id"]
            isOneToOne: false
            referencedRelation: "phase_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      project_key_skills: {
        Row: {
          created_at: string
          display_order: number
          id: string
          project_id: string
          required_for_kickoff: boolean
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          project_id: string
          required_for_kickoff?: boolean
          skill_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          project_id?: string
          required_for_kickoff?: boolean
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_key_skills_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_key_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      project_owners: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          invitation_status: string | null
          invitation_token: string | null
          invited_by: string | null
          invited_email: string | null
          invited_user_id: string | null
          project_id: string | null
          terms_version: string | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          invitation_status?: string | null
          invitation_token?: string | null
          invited_by?: string | null
          invited_email?: string | null
          invited_user_id?: string | null
          project_id?: string | null
          terms_version?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          invitation_status?: string | null
          invitation_token?: string | null
          invited_by?: string | null
          invited_email?: string | null
          invited_user_id?: string | null
          project_id?: string | null
          terms_version?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_owners_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_phases: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_linked: boolean | null
          is_standard: boolean | null
          linked_flow_type: string | null
          name: string
          position_rule: string | null
          position_value: number | null
          project_id: string
          source_phase_id: string | null
          source_project_id: string | null
          structure_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_linked?: boolean | null
          is_standard?: boolean | null
          linked_flow_type?: string | null
          name: string
          position_rule?: string | null
          position_value?: number | null
          project_id: string
          source_phase_id?: string | null
          source_project_id?: string | null
          structure_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_linked?: boolean | null
          is_standard?: boolean | null
          linked_flow_type?: string | null
          name?: string
          position_rule?: string | null
          position_value?: number | null
          project_id?: string
          source_phase_id?: string | null
          source_project_id?: string | null
          structure_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_phases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_phases_source_phase_id_fkey"
            columns: ["source_phase_id"]
            isOneToOne: false
            referencedRelation: "project_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_phases_source_project_id_fkey"
            columns: ["source_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_plans: {
        Row: {
          contingency_percent: number
          created_at: string
          description: string
          id: string
          line_items: NonNullable<Json>
          name: string
          notes: string
          sales_tax_percent: number
          state: string
          task_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contingency_percent?: number
          created_at?: string
          description?: string
          id?: string
          line_items?: NonNullable<Json>
          name: string
          notes?: string
          sales_tax_percent?: number
          state?: string
          task_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          contingency_percent?: number
          created_at?: string
          description?: string
          id?: string
          line_items?: NonNullable<Json>
          name?: string
          notes?: string
          sales_tax_percent?: number
          state?: string
          task_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      project_quality_levels: {
        Row: {
          created_at: string
          example_image_urls: NonNullable<Json>
          id: string
          kickoff_summary: string | null
          outcome_summary: string
          process_summary: string
          project_id: string
          quality_level: string
          updated_at: string
          vs_lower_summary: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          example_image_urls?: NonNullable<Json>
          id?: string
          kickoff_summary?: string | null
          outcome_summary: string
          process_summary: string
          project_id: string
          quality_level: string
          updated_at?: string
          vs_lower_summary?: string | null
        }
        Update: {
          created_at?: string
          example_image_urls?: NonNullable<Json>
          id?: string
          kickoff_summary?: string | null
          outcome_summary?: string
          process_summary?: string
          project_id?: string
          quality_level?: string
          updated_at?: string
          vs_lower_summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_quality_levels_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_risk_rules: {
        Row: {
          conditions: NonNullable<Json>
          created_at: string
          delta: number | null
          display_order: number
          effect: string
          id: string
          project_id: string
          rationale: string
          target_id: string
          target_kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conditions: NonNullable<Json>
          created_at?: string
          delta?: number | null
          display_order?: number
          effect: string
          id?: string
          project_id: string
          rationale: string
          target_id: string
          target_kind: string
          updated_at?: string
        }
        Update: {
          conditions?: NonNullable<Json>
          created_at?: string
          delta?: number | null
          display_order?: number
          effect?: string
          id?: string
          project_id?: string
          rationale?: string
          target_id?: string
          target_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_risk_rules_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_risks: {
        Row: {
          benefit: string | null
          budget_impact_high: number | null
          budget_impact_low: number | null
          created_at: string | null
          detection_score: number | null
          display_order: number | null
          duplicate_of_pfmea_failure_mode_id: string | null
          id: string
          impact: string | null
          implicated_item_id: string | null
          implicated_item_kind:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          likelihood: string
          mitigation_actions: Json | null
          mitigation_cost: number | null
          mitigation_effort_level: string | null
          mitigation_strategy: string | null
          occurrence_driver: string | null
          occurrence_score: number | null
          operation_step_id: string | null
          prevention_strength: string | null
          project_id: string
          recommendation: string | null
          risk_description: string | null
          risk_dimension: string | null
          risk_title: string
          schedule_impact_high_days: number | null
          schedule_impact_low_days: number | null
          severity: string
          severity_score: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          benefit?: string | null
          budget_impact_high?: number | null
          budget_impact_low?: number | null
          created_at?: string | null
          detection_score?: number | null
          display_order?: number | null
          duplicate_of_pfmea_failure_mode_id?: string | null
          id?: string
          impact?: string | null
          implicated_item_id?: string | null
          implicated_item_kind?:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          likelihood?: string
          mitigation_actions?: Json | null
          mitigation_cost?: number | null
          mitigation_effort_level?: string | null
          mitigation_strategy?: string | null
          occurrence_driver?: string | null
          occurrence_score?: number | null
          operation_step_id?: string | null
          prevention_strength?: string | null
          project_id: string
          recommendation?: string | null
          risk_description?: string | null
          risk_dimension?: string | null
          risk_title: string
          schedule_impact_high_days?: number | null
          schedule_impact_low_days?: number | null
          severity?: string
          severity_score?: number | null
          updated_at?: string | null
        }
        Update: {
          benefit?: string | null
          budget_impact_high?: number | null
          budget_impact_low?: number | null
          created_at?: string | null
          detection_score?: number | null
          display_order?: number | null
          duplicate_of_pfmea_failure_mode_id?: string | null
          id?: string
          impact?: string | null
          implicated_item_id?: string | null
          implicated_item_kind?:
            | Database["public"]["Enums"]["risk_item_kind"]
            | null
          likelihood?: string
          mitigation_actions?: Json | null
          mitigation_cost?: number | null
          mitigation_effort_level?: string | null
          mitigation_strategy?: string | null
          occurrence_driver?: string | null
          occurrence_score?: number | null
          operation_step_id?: string | null
          prevention_strength?: string | null
          project_id?: string
          recommendation?: string | null
          risk_description?: string | null
          risk_dimension?: string | null
          risk_title?: string
          schedule_impact_high_days?: number | null
          schedule_impact_low_days?: number | null
          severity?: string
          severity_score?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_risks_duplicate_of_pfmea_failure_mode_id_fkey"
            columns: ["duplicate_of_pfmea_failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_risks_occurrence_driver_fkey"
            columns: ["occurrence_driver"]
            isOneToOne: false
            referencedRelation: "risk_occurrence_drivers"
            referencedColumns: ["driver"]
          },
          {
            foreignKeyName: "project_risks_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_risks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_assumptions: {
        Row: {
          acknowledged_at: string | null
          branch_operation_id: string | null
          category: string
          check_operation_step_id: string | null
          check_output_id: string | null
          created_at: string
          display_order: number
          excluded_at: string | null
          excluded_statement: string | null
          handling: string
          id: string
          project_run_id: string
          protected_goals: string[]
          source_assumption_id: string
          source_level: string
          source_project_id: string
          statement: string
          violated_at: string | null
          violation_note: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          branch_operation_id?: string | null
          category: string
          check_operation_step_id?: string | null
          check_output_id?: string | null
          created_at?: string
          display_order: number
          excluded_at?: string | null
          excluded_statement?: string | null
          handling: string
          id?: string
          project_run_id: string
          protected_goals: string[]
          source_assumption_id: string
          source_level: string
          source_project_id: string
          statement: string
          violated_at?: string | null
          violation_note?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          branch_operation_id?: string | null
          category?: string
          check_operation_step_id?: string | null
          check_output_id?: string | null
          created_at?: string
          display_order?: number
          excluded_at?: string | null
          excluded_statement?: string | null
          handling?: string
          id?: string
          project_run_id?: string
          protected_goals?: string[]
          source_assumption_id?: string
          source_level?: string
          source_project_id?: string
          statement?: string
          violated_at?: string | null
          violation_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_run_assumptions_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_assumptions_source_project_id_fkey"
            columns: ["source_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_budget_lines: {
        Row: {
          base_quantity: number
          calculated_amount: number | null
          catalog_unit_cost: number | null
          category: string
          contingency_percent: number | null
          cost_unit: string
          created_at: string
          display_order: number
          id: string
          line_description: string | null
          line_title: string
          material_id: string | null
          phase_id: string | null
          project_run_id: string
          quantity: number
          quantity_overridden: boolean
          quantity_per_scaling_unit: number
          scales_with_project: boolean
          section_label: string | null
          selected_quality_tier: string | null
          selected_unit_cost: number | null
          shopping_item_key: string | null
          source_kind: string
          template_budget_line_id: string | null
          tier_overridden: boolean
          unit_cost_economy: number | null
          unit_cost_max: number | null
          unit_cost_mid: number | null
          unit_cost_min: number | null
          unit_cost_premium: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_quantity?: number
          calculated_amount?: number | null
          catalog_unit_cost?: number | null
          category?: string
          contingency_percent?: number | null
          cost_unit?: string
          created_at?: string
          display_order?: number
          id?: string
          line_description?: string | null
          line_title: string
          material_id?: string | null
          phase_id?: string | null
          project_run_id: string
          quantity?: number
          quantity_overridden?: boolean
          quantity_per_scaling_unit?: number
          scales_with_project?: boolean
          section_label?: string | null
          selected_quality_tier?: string | null
          selected_unit_cost?: number | null
          shopping_item_key?: string | null
          source_kind?: string
          template_budget_line_id?: string | null
          tier_overridden?: boolean
          unit_cost_economy?: number | null
          unit_cost_max?: number | null
          unit_cost_mid?: number | null
          unit_cost_min?: number | null
          unit_cost_premium?: number | null
          updated_at?: string
        }
        Update: {
          base_quantity?: number
          calculated_amount?: number | null
          catalog_unit_cost?: number | null
          category?: string
          contingency_percent?: number | null
          cost_unit?: string
          created_at?: string
          display_order?: number
          id?: string
          line_description?: string | null
          line_title?: string
          material_id?: string | null
          phase_id?: string | null
          project_run_id?: string
          quantity?: number
          quantity_overridden?: boolean
          quantity_per_scaling_unit?: number
          scales_with_project?: boolean
          section_label?: string | null
          selected_quality_tier?: string | null
          selected_unit_cost?: number | null
          shopping_item_key?: string | null
          source_kind?: string
          template_budget_line_id?: string | null
          tier_overridden?: boolean
          unit_cost_economy?: number | null
          unit_cost_max?: number | null
          unit_cost_mid?: number | null
          unit_cost_min?: number | null
          unit_cost_premium?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_budget_lines_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_budget_lines_template_budget_line_id_fkey"
            columns: ["template_budget_line_id"]
            isOneToOne: false
            referencedRelation: "project_budget_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_guarantee_claims: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision_amount_cents: number | null
          decision_note: string | null
          description: string
          evidence: Json | null
          goal: string
          id: string
          opened_at: string
          project_run_id: string
          recovery_closed_at: string | null
          refund_requested_at: string | null
          status: string
          subscription_cap_cents: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision_amount_cents?: number | null
          decision_note?: string | null
          description: string
          evidence?: Json | null
          goal: string
          id?: string
          opened_at?: string
          project_run_id: string
          recovery_closed_at?: string | null
          refund_requested_at?: string | null
          status: string
          subscription_cap_cents?: number | null
          user_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision_amount_cents?: number | null
          decision_note?: string | null
          description?: string
          evidence?: Json | null
          goal?: string
          id?: string
          opened_at?: string
          project_run_id?: string
          recovery_closed_at?: string | null
          refund_requested_at?: string | null
          status?: string
          subscription_cap_cents?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_guarantee_claims_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_guarantee_events: {
        Row: {
          created_at: string
          ends_coverage: boolean
          event_type: string
          id: string
          note: string | null
          project_run_id: string
          run_assumption_id: string | null
          step_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_coverage: boolean
          event_type: string
          id?: string
          note?: string | null
          project_run_id: string
          run_assumption_id?: string | null
          step_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          ends_coverage?: boolean
          event_type?: string
          id?: string
          note?: string | null
          project_run_id?: string
          run_assumption_id?: string | null
          step_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_guarantee_events_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_guarantee_events_run_assumption_id_fkey"
            columns: ["run_assumption_id"]
            isOneToOne: false
            referencedRelation: "project_run_assumptions"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_key_characteristics: {
        Row: {
          action_priority: string
          attention_reason: string
          computed_at: string
          id: string
          item_id: string | null
          item_kind: Database["public"]["Enums"]["risk_item_kind"]
          item_label: string
          occurrence_driver: string
          operation_step_id: string
          project_run_id: string
          project_run_risk_id: string
          risk_dimension: string
        }
        ComputedFields: never
        Insert: {
          action_priority: string
          attention_reason: string
          computed_at?: string
          id?: string
          item_id?: string | null
          item_kind: Database["public"]["Enums"]["risk_item_kind"]
          item_label: string
          occurrence_driver: string
          operation_step_id: string
          project_run_id: string
          project_run_risk_id: string
          risk_dimension: string
        }
        Update: {
          action_priority?: string
          attention_reason?: string
          computed_at?: string
          id?: string
          item_id?: string | null
          item_kind?: Database["public"]["Enums"]["risk_item_kind"]
          item_label?: string
          occurrence_driver?: string
          operation_step_id?: string
          project_run_id?: string
          project_run_risk_id?: string
          risk_dimension?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_key_characteristics_action_priority_fkey"
            columns: ["action_priority"]
            isOneToOne: false
            referencedRelation: "risk_action_priority_labels"
            referencedColumns: ["action_priority"]
          },
          {
            foreignKeyName: "project_run_key_characteristics_occurrence_driver_fkey"
            columns: ["occurrence_driver"]
            isOneToOne: false
            referencedRelation: "risk_occurrence_drivers"
            referencedColumns: ["driver"]
          },
          {
            foreignKeyName: "project_run_key_characteristics_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_key_characteristics_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_key_characteristics_project_run_risk_id_fkey"
            columns: ["project_run_risk_id"]
            isOneToOne: false
            referencedRelation: "project_run_risks"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_photos: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          operation_name: string | null
          phase_name: string | null
          photo_role: string | null
          photo_type: string | null
          photo_url: string
          project_run_id: string
          space_id: string | null
          step_title: string | null
          taken_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          operation_name?: string | null
          phase_name?: string | null
          photo_role?: string | null
          photo_type?: string | null
          photo_url: string
          project_run_id: string
          space_id?: string | null
          step_title?: string | null
          taken_at?: string | null
          user_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          operation_name?: string | null
          phase_name?: string | null
          photo_role?: string | null
          photo_type?: string | null
          photo_url?: string
          project_run_id?: string
          space_id?: string | null
          step_title?: string | null
          taken_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_photos_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_planning_change_events: {
        Row: {
          change_detail: Json | null
          change_summary: string
          id: string
          occurred_at: string
          planning_tool: string
          project_run_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          change_detail?: Json | null
          change_summary: string
          id?: string
          occurred_at?: string
          planning_tool: string
          project_run_id: string
          user_id: string
        }
        Update: {
          change_detail?: Json | null
          change_summary?: string
          id?: string
          occurred_at?: string
          planning_tool?: string
          project_run_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_planning_change_events_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_quality_levels: {
        Row: {
          created_at: string
          example_image_urls: NonNullable<Json>
          id: string
          kickoff_summary: string | null
          outcome_summary: string
          process_summary: string
          project_run_id: string
          quality_level: string
          source_project_id: string
          source_project_name: string
          vs_lower_summary: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          example_image_urls?: NonNullable<Json>
          id?: string
          kickoff_summary?: string | null
          outcome_summary: string
          process_summary: string
          project_run_id: string
          quality_level: string
          source_project_id: string
          source_project_name: string
          vs_lower_summary?: string | null
        }
        Update: {
          created_at?: string
          example_image_urls?: NonNullable<Json>
          id?: string
          kickoff_summary?: string | null
          outcome_summary?: string
          process_summary?: string
          project_run_id?: string
          quality_level?: string
          source_project_id?: string
          source_project_name?: string
          vs_lower_summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_run_quality_levels_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_quality_levels_source_project_id_fkey"
            columns: ["source_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_risk_profile: {
        Row: {
          computed_at: string
          dimension: string
          high_count: number
          id: string
          low_count: number
          medium_count: number
          project_run_id: string
          unscored_count: number
          worst_action_priority: string | null
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          dimension: string
          high_count?: number
          id?: string
          low_count?: number
          medium_count?: number
          project_run_id: string
          unscored_count?: number
          worst_action_priority?: string | null
        }
        Update: {
          computed_at?: string
          dimension?: string
          high_count?: number
          id?: string
          low_count?: number
          medium_count?: number
          project_run_id?: string
          unscored_count?: number
          worst_action_priority?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_run_risk_profile_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_risk_profile_worst_action_priority_fkey"
            columns: ["worst_action_priority"]
            isOneToOne: false
            referencedRelation: "risk_action_priority_labels"
            referencedColumns: ["action_priority"]
          },
        ]
      }
      project_run_risks: {
        Row: {
          action_priority: string | null
          applied_rule_audit: Json | null
          benefit: string | null
          budget_impact_high: number | null
          budget_impact_low: number | null
          created_at: string | null
          detection_score: number | null
          display_order: number | null
          excluded_by_customization: boolean
          from_standard_foundation: boolean
          hidden_from_register: boolean
          id: string
          impact: string | null
          is_spiked: boolean
          likelihood: string
          mitigation_actions: Json | null
          mitigation_cost: number | null
          mitigation_effort_level: string | null
          mitigation_strategy: string | null
          occurrence_score: number | null
          operation_step_id: string | null
          project_run_id: string
          recommendation: string | null
          risk_description: string | null
          risk_dimension: string | null
          risk_title: string
          rpn: number | null
          schedule_impact_high_days: number | null
          schedule_impact_low_days: number | null
          severity: string
          severity_score: number | null
          source: string | null
          source_template_id: string | null
          status: string | null
          template_risk_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_priority?: string | null
          applied_rule_audit?: Json | null
          benefit?: string | null
          budget_impact_high?: number | null
          budget_impact_low?: number | null
          created_at?: string | null
          detection_score?: number | null
          display_order?: number | null
          excluded_by_customization?: boolean
          from_standard_foundation?: boolean
          hidden_from_register?: boolean
          id?: string
          impact?: string | null
          is_spiked?: boolean
          likelihood?: string
          mitigation_actions?: Json | null
          mitigation_cost?: number | null
          mitigation_effort_level?: string | null
          mitigation_strategy?: string | null
          occurrence_score?: number | null
          operation_step_id?: string | null
          project_run_id: string
          recommendation?: string | null
          risk_description?: string | null
          risk_dimension?: string | null
          risk_title: string
          rpn?: number | null
          schedule_impact_high_days?: number | null
          schedule_impact_low_days?: number | null
          severity?: string
          severity_score?: number | null
          source?: string | null
          source_template_id?: string | null
          status?: string | null
          template_risk_id?: string | null
          updated_at?: string | null
        }
        Update: {
          action_priority?: string | null
          applied_rule_audit?: Json | null
          benefit?: string | null
          budget_impact_high?: number | null
          budget_impact_low?: number | null
          created_at?: string | null
          detection_score?: number | null
          display_order?: number | null
          excluded_by_customization?: boolean
          from_standard_foundation?: boolean
          hidden_from_register?: boolean
          id?: string
          impact?: string | null
          is_spiked?: boolean
          likelihood?: string
          mitigation_actions?: Json | null
          mitigation_cost?: number | null
          mitigation_effort_level?: string | null
          mitigation_strategy?: string | null
          occurrence_score?: number | null
          operation_step_id?: string | null
          project_run_id?: string
          recommendation?: string | null
          risk_description?: string | null
          risk_dimension?: string | null
          risk_title?: string
          rpn?: number | null
          schedule_impact_high_days?: number | null
          schedule_impact_low_days?: number | null
          severity?: string
          severity_score?: number | null
          source?: string | null
          source_template_id?: string | null
          status?: string | null
          template_risk_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_run_risks_action_priority_fkey"
            columns: ["action_priority"]
            isOneToOne: false
            referencedRelation: "risk_action_priority_labels"
            referencedColumns: ["action_priority"]
          },
          {
            foreignKeyName: "project_run_risks_operation_step_id_fkey"
            columns: ["operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_risks_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_schedule_revisions: {
        Row: {
          created_at: string
          finish_at: string
          id: string
          project_run_id: string
          schedule_events: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finish_at: string
          id?: string
          project_run_id: string
          schedule_events: NonNullable<Json>
          source: string
        }
        Update: {
          created_at?: string
          finish_at?: string
          id?: string
          project_run_id?: string
          schedule_events?: NonNullable<Json>
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_schedule_revisions_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_spaces: {
        Row: {
          created_at: string
          home_space_id: string | null
          id: string
          is_from_home: boolean | null
          priority: number | null
          project_run_id: string
          quality_concern: string | null
          scale_unit: string | null
          scale_value: number | null
          sizing_by_unit: Json | null
          space_name: string
          space_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          home_space_id?: string | null
          id?: string
          is_from_home?: boolean | null
          priority?: number | null
          project_run_id: string
          quality_concern?: string | null
          scale_unit?: string | null
          scale_value?: number | null
          sizing_by_unit?: Json | null
          space_name: string
          space_type?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          home_space_id?: string | null
          id?: string
          is_from_home?: boolean | null
          priority?: number | null
          project_run_id?: string
          quality_concern?: string | null
          scale_unit?: string | null
          scale_value?: number | null
          sizing_by_unit?: Json | null
          space_name?: string
          space_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_spaces_home_space_id_fkey"
            columns: ["home_space_id"]
            isOneToOne: false
            referencedRelation: "home_spaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_spaces_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_step_instructions: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          instruction_level: string
          project_run_id: string
          template_step_id: string
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string
          id?: string
          instruction_level: string
          project_run_id: string
          template_step_id: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          instruction_level?: string
          project_run_id?: string
          template_step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_step_instructions_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_toolio_handoffs: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          family_public_key: string | null
          id: string
          project_run_id: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          family_public_key?: string | null
          id?: string
          project_run_id: string
          token: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          family_public_key?: string | null
          id?: string
          project_run_id?: string
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_toolio_handoffs_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_run_toolio_orders: {
        Row: {
          handoff_id: string | null
          id: string
          placed_at: string
          project_run_id: string
          raw_summary: Json | null
          status: string
          toolio_order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          handoff_id?: string | null
          id?: string
          placed_at: string
          project_run_id: string
          raw_summary?: Json | null
          status: string
          toolio_order_id: string
          updated_at?: string
        }
        Update: {
          handoff_id?: string | null
          id?: string
          placed_at?: string
          project_run_id?: string
          raw_summary?: Json | null
          status?: string
          toolio_order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_run_toolio_orders_handoff_id_fkey"
            columns: ["handoff_id"]
            isOneToOne: false
            referencedRelation: "project_run_toolio_handoffs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_run_toolio_orders_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      project_runs: {
        Row: {
          access_constrained: boolean | null
          accountability_partner: string | null
          actual_end_date: string | null
          budget_data: Json | null
          category: string | null
          completed_steps: Json | null
          concealed_conditions_likelihood: number | null
          created_at: string
          current_operation_id: string | null
          current_phase_id: string | null
          current_step_id: string | null
          custom_project_name: string | null
          custom_work_examples: Json | null
          customization_decisions: Json | null
          description: string | null
          effort_level: string | null
          end_date: string | null
          estimated_time: string | null
          estimated_total_time: string | null
          first_schedule_finish_at: string | null
          home_id: string | null
          id: string
          initial_budget: string | null
          initial_quality_goal: string | null
          initial_sizing: Json | null
          initial_timeline: string | null
          inspection_lag_days: number | null
          instruction_level_preference: string | null
          is_manual_entry: boolean | null
          issue_reports: Json | null
          item_type: string | null
          latest_acceptable_date: string | null
          long_lead_item_count: number | null
          material_readiness_ratio: number | null
          moisture_substrate_concern: boolean | null
          name: string
          notes_data: NonNullable<Json>
          open_decision_count: number | null
          outdoor_season_conflict: boolean | null
          output_check_results: Json | null
          permit_required: boolean | null
          phase_ratings: Json | null
          phases: Json | null
          plan_end_date: string | null
          planning_completed_at: string | null
          planning_scope_baseline: Json | null
          ppe_ventilation_ready: boolean | null
          progress: number | null
          progress_reporting_style: string | null
          project_challenge_items: Json | null
          project_challenges: string | null
          project_id: string | null
          project_leader: string | null
          project_photos: Json | null
          quality_control_settings: Json | null
          scaling_unit: string | null
          schedule_events: Json | null
          schedule_optimization_method: string | null
          shopping_checklist_data: Json | null
          skill_level: string | null
          start_date: string | null
          status: string | null
          step_completion_percentages: Json | null
          step_hours_overrides: Json | null
          time_tracking: Json | null
          trade_lead_time_days: number | null
          typical_project_size: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_constrained?: boolean | null
          accountability_partner?: string | null
          actual_end_date?: string | null
          budget_data?: Json | null
          category?: string | null
          completed_steps?: Json | null
          concealed_conditions_likelihood?: number | null
          created_at?: string
          current_operation_id?: string | null
          current_phase_id?: string | null
          current_step_id?: string | null
          custom_project_name?: string | null
          custom_work_examples?: Json | null
          customization_decisions?: Json | null
          description?: string | null
          effort_level?: string | null
          end_date?: string | null
          estimated_time?: string | null
          estimated_total_time?: string | null
          first_schedule_finish_at?: string | null
          home_id?: string | null
          id?: string
          initial_budget?: string | null
          initial_quality_goal?: string | null
          initial_sizing?: Json | null
          initial_timeline?: string | null
          inspection_lag_days?: number | null
          instruction_level_preference?: string | null
          is_manual_entry?: boolean | null
          issue_reports?: Json | null
          item_type?: string | null
          latest_acceptable_date?: string | null
          long_lead_item_count?: number | null
          material_readiness_ratio?: number | null
          moisture_substrate_concern?: boolean | null
          name: string
          notes_data?: NonNullable<Json>
          open_decision_count?: number | null
          outdoor_season_conflict?: boolean | null
          output_check_results?: Json | null
          permit_required?: boolean | null
          phase_ratings?: Json | null
          phases?: Json | null
          plan_end_date?: string | null
          planning_completed_at?: string | null
          planning_scope_baseline?: Json | null
          ppe_ventilation_ready?: boolean | null
          progress?: number | null
          progress_reporting_style?: string | null
          project_challenge_items?: Json | null
          project_challenges?: string | null
          project_id?: string | null
          project_leader?: string | null
          project_photos?: Json | null
          quality_control_settings?: Json | null
          scaling_unit?: string | null
          schedule_events?: Json | null
          schedule_optimization_method?: string | null
          shopping_checklist_data?: Json | null
          skill_level?: string | null
          start_date?: string | null
          status?: string | null
          step_completion_percentages?: Json | null
          step_hours_overrides?: Json | null
          time_tracking?: Json | null
          trade_lead_time_days?: number | null
          typical_project_size?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_constrained?: boolean | null
          accountability_partner?: string | null
          actual_end_date?: string | null
          budget_data?: Json | null
          category?: string | null
          completed_steps?: Json | null
          concealed_conditions_likelihood?: number | null
          created_at?: string
          current_operation_id?: string | null
          current_phase_id?: string | null
          current_step_id?: string | null
          custom_project_name?: string | null
          custom_work_examples?: Json | null
          customization_decisions?: Json | null
          description?: string | null
          effort_level?: string | null
          end_date?: string | null
          estimated_time?: string | null
          estimated_total_time?: string | null
          first_schedule_finish_at?: string | null
          home_id?: string | null
          id?: string
          initial_budget?: string | null
          initial_quality_goal?: string | null
          initial_sizing?: Json | null
          initial_timeline?: string | null
          inspection_lag_days?: number | null
          instruction_level_preference?: string | null
          is_manual_entry?: boolean | null
          issue_reports?: Json | null
          item_type?: string | null
          latest_acceptable_date?: string | null
          long_lead_item_count?: number | null
          material_readiness_ratio?: number | null
          moisture_substrate_concern?: boolean | null
          name?: string
          notes_data?: NonNullable<Json>
          open_decision_count?: number | null
          outdoor_season_conflict?: boolean | null
          output_check_results?: Json | null
          permit_required?: boolean | null
          phase_ratings?: Json | null
          phases?: Json | null
          plan_end_date?: string | null
          planning_completed_at?: string | null
          planning_scope_baseline?: Json | null
          ppe_ventilation_ready?: boolean | null
          progress?: number | null
          progress_reporting_style?: string | null
          project_challenge_items?: Json | null
          project_challenges?: string | null
          project_id?: string | null
          project_leader?: string | null
          project_photos?: Json | null
          quality_control_settings?: Json | null
          scaling_unit?: string | null
          schedule_events?: Json | null
          schedule_optimization_method?: string | null
          shopping_checklist_data?: Json | null
          skill_level?: string | null
          start_date?: string | null
          status?: string | null
          step_completion_percentages?: Json | null
          step_hours_overrides?: Json | null
          time_tracking?: Json | null
          trade_lead_time_days?: number | null
          typical_project_size?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_runs_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          budget_per_typical_size: string | null
          budget_per_unit: string | null
          category: string[] | null
          cover_image: string | null
          created_at: string
          custom_work_examples: Json | null
          description: string | null
          effort_level: string | null
          estimated_cost: string | null
          estimated_time: string | null
          estimated_total_time: string | null
          foundation_project_id: string | null
          icon: string | null
          id: string
          images: string[] | null
          instructions_data_sources: string | null
          is_current_version: boolean | null
          is_foundational: boolean
          is_popular: boolean
          is_standard: boolean | null
          item_type: string | null
          name: string
          parent_project_id: string | null
          phases: Json | null
          project_challenge_items: Json | null
          project_challenges: string | null
          project_type: string | null
          public_key: string | null
          publish_status: string | null
          release_date: string | null
          revision_notes: string | null
          revision_number: number | null
          scaling_unit: string | null
          scheduling_prerequisites: NonNullable<Json>
          skill_level: string | null
          tags: string[] | null
          typical_project_size: number | null
          updated_at: string
          user_id: string | null
          visibility_status: string
        }
        ComputedFields: never
        Insert: {
          budget_per_typical_size?: string | null
          budget_per_unit?: string | null
          category?: string[] | null
          cover_image?: string | null
          created_at?: string
          custom_work_examples?: Json | null
          description?: string | null
          effort_level?: string | null
          estimated_cost?: string | null
          estimated_time?: string | null
          estimated_total_time?: string | null
          foundation_project_id?: string | null
          icon?: string | null
          id?: string
          images?: string[] | null
          instructions_data_sources?: string | null
          is_current_version?: boolean | null
          is_foundational?: boolean
          is_popular?: boolean
          is_standard?: boolean | null
          item_type?: string | null
          name: string
          parent_project_id?: string | null
          phases?: Json | null
          project_challenge_items?: Json | null
          project_challenges?: string | null
          project_type?: string | null
          public_key?: string | null
          publish_status?: string | null
          release_date?: string | null
          revision_notes?: string | null
          revision_number?: number | null
          scaling_unit?: string | null
          scheduling_prerequisites?: NonNullable<Json>
          skill_level?: string | null
          tags?: string[] | null
          typical_project_size?: number | null
          updated_at?: string
          user_id?: string | null
          visibility_status?: string
        }
        Update: {
          budget_per_typical_size?: string | null
          budget_per_unit?: string | null
          category?: string[] | null
          cover_image?: string | null
          created_at?: string
          custom_work_examples?: Json | null
          description?: string | null
          effort_level?: string | null
          estimated_cost?: string | null
          estimated_time?: string | null
          estimated_total_time?: string | null
          foundation_project_id?: string | null
          icon?: string | null
          id?: string
          images?: string[] | null
          instructions_data_sources?: string | null
          is_current_version?: boolean | null
          is_foundational?: boolean
          is_popular?: boolean
          is_standard?: boolean | null
          item_type?: string | null
          name?: string
          parent_project_id?: string | null
          phases?: Json | null
          project_challenge_items?: Json | null
          project_challenges?: string | null
          project_type?: string | null
          public_key?: string | null
          publish_status?: string | null
          release_date?: string | null
          revision_notes?: string | null
          revision_number?: number | null
          scaling_unit?: string | null
          scheduling_prerequisites?: NonNullable<Json>
          skill_level?: string | null
          tags?: string[] | null
          typical_project_size?: number | null
          updated_at?: string
          user_id?: string | null
          visibility_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_foundation_project_id_fkey"
            columns: ["foundation_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_parent_project_id_fkey"
            columns: ["parent_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      rework_events: {
        Row: {
          applied_at: string | null
          comments: string | null
          created_at: string
          id: string
          phase_id: string | null
          phase_name: string | null
          photo_paths: string[]
          project_run_id: string
          recovery_plan: NonNullable<Json>
          resolved_at: string | null
          severity: string
          status: string
          step_id: string | null
          step_title: string | null
          template_family: string | null
          template_project_id: string | null
          triage_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          comments?: string | null
          created_at?: string
          id?: string
          phase_id?: string | null
          phase_name?: string | null
          photo_paths?: string[]
          project_run_id: string
          recovery_plan?: NonNullable<Json>
          resolved_at?: string | null
          severity: string
          status?: string
          step_id?: string | null
          step_title?: string | null
          template_family?: string | null
          template_project_id?: string | null
          triage_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          applied_at?: string | null
          comments?: string | null
          created_at?: string
          id?: string
          phase_id?: string | null
          phase_name?: string | null
          photo_paths?: string[]
          project_run_id?: string
          recovery_plan?: NonNullable<Json>
          resolved_at?: string | null
          severity?: string
          status?: string
          step_id?: string | null
          step_title?: string | null
          template_family?: string | null
          template_project_id?: string | null
          triage_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rework_events_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rework_events_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      rework_operation_triggers: {
        Row: {
          created_at: string
          failure_mode_id: string | null
          id: string
          output_id: string | null
          rework_operation_id: string
          trigger_operation_step_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failure_mode_id?: string | null
          id?: string
          output_id?: string | null
          rework_operation_id: string
          trigger_operation_step_id: string
        }
        Update: {
          created_at?: string
          failure_mode_id?: string | null
          id?: string
          output_id?: string | null
          rework_operation_id?: string
          trigger_operation_step_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rework_operation_triggers_failure_mode_id_fkey"
            columns: ["failure_mode_id"]
            isOneToOne: false
            referencedRelation: "pfmea_failure_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rework_operation_triggers_rework_operation_id_fkey"
            columns: ["rework_operation_id"]
            isOneToOne: false
            referencedRelation: "phase_operations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rework_operation_triggers_trigger_operation_step_id_fkey"
            columns: ["trigger_operation_step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_action_priority_labels: {
        Row: {
          action_priority: string
          consumer_description: string
          consumer_label: string
          counts_for_key_characteristic: boolean
          created_at: string
          updated_at: string
          urgency_rank: number
        }
        ComputedFields: never
        Insert: {
          action_priority: string
          consumer_description: string
          consumer_label: string
          counts_for_key_characteristic: boolean
          created_at?: string
          updated_at?: string
          urgency_rank: number
        }
        Update: {
          action_priority?: string
          consumer_description?: string
          consumer_label?: string
          counts_for_key_characteristic?: boolean
          created_at?: string
          updated_at?: string
          urgency_rank?: number
        }
        Relationships: []
      }
      risk_occurrence_drivers: {
        Row: {
          created_at: string
          description: string
          display_order: number
          driver: string
          is_human_variable: boolean
          label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          display_order: number
          driver: string
          is_human_variable: boolean
          label: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          display_order?: number
          driver?: string
          is_human_variable?: boolean
          label?: string
          updated_at?: string
        }
        Relationships: []
      }
      role_audit_log: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          ip_address: unknown
          new_role: string
          old_role: string | null
          reason: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          new_role: string
          old_role?: string | null
          reason?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          new_role?: string
          old_role?: string | null
          reason?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      scaled_step_progress: {
        Row: {
          created_at: string
          id: string
          progress_percentage: number
          project_run_id: string
          space_id: string
          step_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          progress_percentage?: number
          project_run_id: string
          space_id: string
          step_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          progress_percentage?: number
          project_run_id?: string
          space_id?: string
          step_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scaled_step_progress_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scaled_step_progress_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "project_run_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_estimate_snapshots: {
        Row: {
          created_at: string
          estimates: NonNullable<Json>
          id: string
          project_run_id: string
          schedule_tempo: string | null
          source: string
          template_project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estimates?: NonNullable<Json>
          id?: string
          project_run_id: string
          schedule_tempo?: string | null
          source: string
          template_project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          estimates?: NonNullable<Json>
          id?: string
          project_run_id?: string
          schedule_tempo?: string | null
          source?: string
          template_project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tile_schedule_estimate_snapshots_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tile_schedule_estimate_snapshots_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      security_events: {
        Row: {
          created_at: string
          description: string | null
          event_type: string
          id: string
          ip_address: unknown
          metadata: Json | null
          severity: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          event_type: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          severity?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          event_type?: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          severity?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      session_fingerprints: {
        Row: {
          created_at: string
          fingerprint_hash: string
          id: string
          ip_address: unknown
          last_verified_at: string
          session_id: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fingerprint_hash: string
          id?: string
          ip_address?: unknown
          last_verified_at?: string
          session_id: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          fingerprint_hash?: string
          id?: string
          ip_address?: unknown
          last_verified_at?: string
          session_id?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      skill_definitions: {
        Row: {
          category: string
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          is_baseline: boolean
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_baseline?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          is_baseline?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      step_duration_actuals: {
        Row: {
          actual_hours: number
          created_at: string
          id: string
          normalized_hours: number
          project_run_id: string
          scale_value: number
          template_project_id: string
          template_step_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actual_hours: number
          created_at?: string
          id?: string
          normalized_hours: number
          project_run_id: string
          scale_value?: number
          template_project_id: string
          template_step_id: string
          user_id: string
        }
        Update: {
          actual_hours?: number
          created_at?: string
          id?: string
          normalized_hours?: number
          project_run_id?: string
          scale_value?: number
          template_project_id?: string
          template_step_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tile_step_duration_actuals_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tile_step_duration_actuals_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      step_duration_stats: {
        Row: {
          completion_count: number
          p20_hours: number | null
          p50_hours: number | null
          p80_hours: number | null
          p90_hours: number | null
          proposed_high: number | null
          proposed_low: number | null
          proposed_medium: number | null
          rework_count: number
          sample_size: number
          sok_level: string
          sok_weight: number
          stuck_count: number
          template_project_id: string
          template_step_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completion_count?: number
          p20_hours?: number | null
          p50_hours?: number | null
          p80_hours?: number | null
          p90_hours?: number | null
          proposed_high?: number | null
          proposed_low?: number | null
          proposed_medium?: number | null
          rework_count?: number
          sample_size?: number
          sok_level?: string
          sok_weight?: number
          stuck_count?: number
          template_project_id: string
          template_step_id: string
          updated_at?: string
        }
        Update: {
          completion_count?: number
          p20_hours?: number | null
          p50_hours?: number | null
          p80_hours?: number | null
          p90_hours?: number | null
          proposed_high?: number | null
          proposed_low?: number | null
          proposed_medium?: number | null
          rework_count?: number
          sample_size?: number
          sok_level?: string
          sok_weight?: number
          stuck_count?: number
          template_project_id?: string
          template_step_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tile_step_duration_stats_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      step_instructions: {
        Row: {
          content: NonNullable<Json>
          created_at: string | null
          id: string
          instruction_level: string
          step_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string | null
          id?: string
          instruction_level: string
          step_id: string
          updated_at?: string | null
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string | null
          id?: string
          instruction_level?: string
          step_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "step_instructions_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "operation_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          price_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end: string
          current_period_start: string
          id?: string
          price_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          price_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stuck_events: {
        Row: {
          created_at: string
          id: string
          phase_id: string | null
          project_run_id: string | null
          resolution_action: string | null
          rework_event_id: string | null
          step_id: string | null
          step_title: string | null
          template_family: string | null
          template_project_id: string | null
          thumbs: number | null
          time_to_unstick_seconds: number | null
          triage_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          phase_id?: string | null
          project_run_id?: string | null
          resolution_action?: string | null
          rework_event_id?: string | null
          step_id?: string | null
          step_title?: string | null
          template_family?: string | null
          template_project_id?: string | null
          thumbs?: number | null
          time_to_unstick_seconds?: number | null
          triage_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          phase_id?: string | null
          project_run_id?: string | null
          resolution_action?: string | null
          rework_event_id?: string | null
          step_id?: string | null
          step_title?: string | null
          template_family?: string | null
          template_project_id?: string | null
          thumbs?: number | null
          time_to_unstick_seconds?: number | null
          triage_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stuck_events_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stuck_events_rework_event_id_fkey"
            columns: ["rework_event_id"]
            isOneToOne: false
            referencedRelation: "rework_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stuck_events_template_project_id_fkey"
            columns: ["template_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      task_shopping_list: {
        Row: {
          id: string
          material_name: string
          quantity: number
          shopped: boolean
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          material_name?: string
          quantity?: number
          shopped?: boolean
          task_id: string
          user_id: string
        }
        Update: {
          id?: string
          material_name?: string
          quantity?: number
          shopped?: boolean
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_shopping_list_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "home_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tool_variations: {
        Row: {
          attribute_definitions: NonNullable<Json>
          attributes: NonNullable<Json>
          core_item_id: string
          created_at: string | null
          description: string | null
          estimated_rental_lifespan_days: number | null
          estimated_weight_lbs: number | null
          id: string
          instructions: Json | null
          name: string
          photo_url: string | null
          pricing: Json | null
          public_key: string | null
          quick_add: boolean | null
          sku: string | null
          updated_at: string | null
          warning_flags: string[] | null
        }
        ComputedFields: never
        Insert: {
          attribute_definitions?: NonNullable<Json>
          attributes?: NonNullable<Json>
          core_item_id: string
          created_at?: string | null
          description?: string | null
          estimated_rental_lifespan_days?: number | null
          estimated_weight_lbs?: number | null
          id: string
          instructions?: Json | null
          name: string
          photo_url?: string | null
          pricing?: Json | null
          public_key?: string | null
          quick_add?: boolean | null
          sku?: string | null
          updated_at?: string | null
          warning_flags?: string[] | null
        }
        Update: {
          attribute_definitions?: NonNullable<Json>
          attributes?: NonNullable<Json>
          core_item_id?: string
          created_at?: string | null
          description?: string | null
          estimated_rental_lifespan_days?: number | null
          estimated_weight_lbs?: number | null
          id?: string
          instructions?: Json | null
          name?: string
          photo_url?: string | null
          pricing?: Json | null
          public_key?: string | null
          quick_add?: boolean | null
          sku?: string | null
          updated_at?: string | null
          warning_flags?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "tool_variations_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      tools: {
        Row: {
          alternates: string | null
          attribute_definitions: NonNullable<Json>
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          instructions: Json | null
          name: string
          name_key: string
          photo_url: string | null
          public_key: string
          specialty_scale: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alternates?: string | null
          attribute_definitions?: NonNullable<Json>
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          instructions?: Json | null
          name: string
          name_key: string
          photo_url?: string | null
          public_key: string
          specialty_scale?: number
          updated_at?: string
        }
        Update: {
          alternates?: string | null
          attribute_definitions?: NonNullable<Json>
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          instructions?: Json | null
          name?: string
          name_key?: string
          photo_url?: string | null
          public_key?: string
          specialty_scale?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tools_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      usage_agreements: {
        Row: {
          agreed_at: string
          agreement_type: string
          created_at: string
          id: string
          pdf_storage_path: string | null
          project_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agreed_at?: string
          agreement_type?: string
          created_at?: string
          id?: string
          pdf_storage_path?: string | null
          project_id?: string | null
          user_id: string
        }
        Update: {
          agreed_at?: string
          agreement_type?: string
          created_at?: string
          id?: string
          pdf_storage_path?: string | null
          project_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_agreements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_achievements: {
        Row: {
          achievement_id: string | null
          created_at: string
          earned_at: string
          id: string
          is_read: boolean
          notification_sent: boolean
          phase_name: string | null
          project_run_id: string | null
          reason: string | null
          type: string
          user_id: string
          xp_amount: number
        }
        ComputedFields: never
        Insert: {
          achievement_id?: string | null
          created_at?: string
          earned_at?: string
          id?: string
          is_read?: boolean
          notification_sent?: boolean
          phase_name?: string | null
          project_run_id?: string | null
          reason?: string | null
          type?: string
          user_id: string
          xp_amount?: number
        }
        Update: {
          achievement_id?: string | null
          created_at?: string
          earned_at?: string
          id?: string
          is_read?: boolean
          notification_sent?: boolean
          phase_name?: string | null
          project_run_id?: string | null
          reason?: string | null
          type?: string
          user_id?: string
          xp_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_contractors: {
        Row: {
          address: string | null
          company_name: string | null
          created_at: string
          email: string | null
          id: string
          insurance_verified: boolean | null
          license_number: string | null
          name: string
          notes: string | null
          phone: string | null
          rating: number | null
          trade: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          insurance_verified?: boolean | null
          license_number?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          rating?: number | null
          trade?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          company_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          insurance_verified?: boolean | null
          license_number?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          rating?: number | null
          trade?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_maintenance_tasks: {
        Row: {
          benefits_of_maintenance: string | null
          category: string | null
          created_at: string
          criticality: number | null
          description: string | null
          frequency_days: number
          home_id: string | null
          id: string
          instructions: string | null
          is_active: boolean | null
          last_completed: string | null
          maintenance_template_id: string | null
          next_due: string
          priority: string | null
          progress_percentage: number | null
          recurrence_start_date: string | null
          repair_cost_savings: string | null
          risks_of_skipping: string | null
          schedule_type: string
          seasonal_day: number
          seasonal_months: number[] | null
          summary: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          benefits_of_maintenance?: string | null
          category?: string | null
          created_at?: string
          criticality?: number | null
          description?: string | null
          frequency_days: number
          home_id?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean | null
          last_completed?: string | null
          maintenance_template_id?: string | null
          next_due: string
          priority?: string | null
          progress_percentage?: number | null
          recurrence_start_date?: string | null
          repair_cost_savings?: string | null
          risks_of_skipping?: string | null
          schedule_type?: string
          seasonal_day?: number
          seasonal_months?: number[] | null
          summary?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          benefits_of_maintenance?: string | null
          category?: string | null
          created_at?: string
          criticality?: number | null
          description?: string | null
          frequency_days?: number
          home_id?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean | null
          last_completed?: string | null
          maintenance_template_id?: string | null
          next_due?: string
          priority?: string | null
          progress_percentage?: number | null
          recurrence_start_date?: string | null
          repair_cost_savings?: string | null
          risks_of_skipping?: string | null
          schedule_type?: string
          seasonal_day?: number
          seasonal_months?: number[] | null
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_maintenance_tasks_home_id_fkey"
            columns: ["home_id"]
            isOneToOne: false
            referencedRelation: "homes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_maintenance_tasks_maintenance_template_id_fkey"
            columns: ["maintenance_template_id"]
            isOneToOne: false
            referencedRelation: "maintenance_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      user_materials: {
        Row: {
          brand: string | null
          created_at: string
          description: string | null
          id: string
          material_id: string
          name: string
          purchase_location: string | null
          quantity: number
          unit: string | null
          unit_size: string | null
          updated_at: string
          user_id: string
          user_photo_url: string | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          created_at?: string
          description?: string | null
          id?: string
          material_id: string
          name: string
          purchase_location?: string | null
          quantity: number
          unit?: string | null
          unit_size?: string | null
          updated_at?: string
          user_id: string
          user_photo_url?: string | null
        }
        Update: {
          brand?: string | null
          created_at?: string
          description?: string | null
          id?: string
          material_id?: string
          name?: string
          purchase_location?: string | null
          quantity?: number
          unit?: string | null
          unit_size?: string | null
          updated_at?: string
          user_id?: string
          user_photo_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_materials_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          avoid_projects: string[] | null
          color_scheme: string
          contingency_percent: number | null
          created_at: string
          do_not_show_workflow_tutorial: boolean
          dust_containment_planned: boolean | null
          finance_constraint: boolean | null
          full_name: string | null
          helper_count: number | null
          home_build_year: string | null
          home_ownership: string | null
          home_state: string | null
          id: string
          live_in_during_project: boolean | null
          nickname: string | null
          occupants_at_risk: boolean | null
          overall_proficiency: number | null
          owned_materials: NonNullable<Json>
          owned_tools: Json | null
          personality_profile: Json | null
          physical_capability: string | null
          preferred_learning_methods: string[] | null
          project_focus: string | null
          project_skills: Json | null
          roles: string[]
          skill_level: string | null
          survey_completed_at: string | null
          temporary_kitchen_bath: boolean | null
          theme_mode: string
          time_zone: string | null
          updated_at: string
          user_id: string
          work_solo: boolean | null
        }
        ComputedFields: never
        Insert: {
          avoid_projects?: string[] | null
          color_scheme?: string
          contingency_percent?: number | null
          created_at?: string
          do_not_show_workflow_tutorial?: boolean
          dust_containment_planned?: boolean | null
          finance_constraint?: boolean | null
          full_name?: string | null
          helper_count?: number | null
          home_build_year?: string | null
          home_ownership?: string | null
          home_state?: string | null
          id?: string
          live_in_during_project?: boolean | null
          nickname?: string | null
          occupants_at_risk?: boolean | null
          overall_proficiency?: number | null
          owned_materials?: NonNullable<Json>
          owned_tools?: Json | null
          personality_profile?: Json | null
          physical_capability?: string | null
          preferred_learning_methods?: string[] | null
          project_focus?: string | null
          project_skills?: Json | null
          roles?: string[]
          skill_level?: string | null
          survey_completed_at?: string | null
          temporary_kitchen_bath?: boolean | null
          theme_mode?: string
          time_zone?: string | null
          updated_at?: string
          user_id: string
          work_solo?: boolean | null
        }
        Update: {
          avoid_projects?: string[] | null
          color_scheme?: string
          contingency_percent?: number | null
          created_at?: string
          do_not_show_workflow_tutorial?: boolean
          dust_containment_planned?: boolean | null
          finance_constraint?: boolean | null
          full_name?: string | null
          helper_count?: number | null
          home_build_year?: string | null
          home_ownership?: string | null
          home_state?: string | null
          id?: string
          live_in_during_project?: boolean | null
          nickname?: string | null
          occupants_at_risk?: boolean | null
          overall_proficiency?: number | null
          owned_materials?: NonNullable<Json>
          owned_tools?: Json | null
          personality_profile?: Json | null
          physical_capability?: string | null
          preferred_learning_methods?: string[] | null
          project_focus?: string | null
          project_skills?: Json | null
          roles?: string[]
          skill_level?: string | null
          survey_completed_at?: string | null
          temporary_kitchen_bath?: boolean | null
          theme_mode?: string
          time_zone?: string | null
          updated_at?: string
          user_id?: string
          work_solo?: boolean | null
        }
        Relationships: []
      }
      user_project_skill_levels: {
        Row: {
          created_at: string
          id: string
          project_id: string
          skill_level: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          skill_level?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          skill_level?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_project_skill_levels_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_projects_runtime: {
        Row: {
          canonical_step_id: string
          created_at: string
          ended_at: string | null
          id: string
          project_run_id: string
          started_at: string | null
          step_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canonical_step_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          project_run_id: string
          started_at?: string | null
          step_id: string
          updated_at?: string
        }
        Update: {
          canonical_step_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          project_run_id?: string
          started_at?: string | null
          step_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_projects_runtime_project_run_id_fkey"
            columns: ["project_run_id"]
            isOneToOne: false
            referencedRelation: "project_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_sessions: {
        Row: {
          id: string
          ip_address: unknown
          is_active: boolean
          session_end: string | null
          session_start: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ip_address?: unknown
          is_active?: boolean
          session_end?: string | null
          session_start?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          id?: string
          ip_address?: unknown
          is_active?: boolean
          session_end?: string | null
          session_start?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_skill_experience: {
        Row: {
          completion_count: number
          created_at: string
          experience_seconds: number
          id: string
          last_practiced_at: string | null
          skill_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completion_count?: number
          created_at?: string
          experience_seconds?: number
          id?: string
          last_practiced_at?: string | null
          skill_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completion_count?: number
          created_at?: string
          experience_seconds?: number
          id?: string
          last_practiced_at?: string | null
          skill_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_skill_experience_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_skill_ratings: {
        Row: {
          assumed_low: boolean
          created_at: string
          id: string
          proficiency: number
          skill_id: string
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assumed_low?: boolean
          created_at?: string
          id?: string
          proficiency: number
          skill_id: string
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assumed_low?: boolean
          created_at?: string
          id?: string
          proficiency?: number
          skill_id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_skill_ratings_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_definitions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_tools: {
        Row: {
          created_at: string
          description: string | null
          id: string
          model_name: string | null
          name: string
          quantity: number
          tool_id: string
          updated_at: string
          user_id: string
          user_photo_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          model_name?: string | null
          name: string
          quantity: number
          tool_id: string
          updated_at?: string
          user_id: string
          user_photo_url?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          model_name?: string | null
          name?: string
          quantity?: number
          tool_id?: string
          updated_at?: string
          user_id?: string
          user_photo_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_tools_tool_id_fkey"
            columns: ["tool_id"]
            isOneToOne: false
            referencedRelation: "tools"
            referencedColumns: ["id"]
          },
        ]
      }
      vocab_aliases: {
        Row: {
          alias: string
          created_at: string
          id: string
          public_key: string
          source: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          created_at?: string
          id?: string
          public_key: string
          source: string
        }
        Update: {
          alias?: string
          created_at?: string
          id?: string
          public_key?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocab_aliases_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      vocab_change_events: {
        Row: {
          change_kind: string
          created_at: string
          entity: string
          payload: NonNullable<Json>
          public_key: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          change_kind: string
          created_at?: string
          entity: string
          payload: NonNullable<Json>
          public_key: string
          seq?: number
        }
        Update: {
          change_kind?: string
          created_at?: string
          entity?: string
          payload?: NonNullable<Json>
          public_key?: string
          seq?: number
        }
        Relationships: []
      }
      vocab_keys: {
        Row: {
          created_at: string
          entity: string
          parent_public_key: string | null
          public_key: string
          removed_at: string | null
          replaced_by_public_key: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity: string
          parent_public_key?: string | null
          public_key: string
          removed_at?: string | null
          replaced_by_public_key?: string | null
        }
        Update: {
          created_at?: string
          entity?: string
          parent_public_key?: string | null
          public_key?: string
          removed_at?: string | null
          replaced_by_public_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vocab_keys_parent_public_key_fkey"
            columns: ["parent_public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
          {
            foreignKeyName: "vocab_keys_replaced_by_public_key_fkey"
            columns: ["replaced_by_public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      vocab_removal_requests: {
        Row: {
          created_at: string
          id: string
          item_name: string
          pp_decided_at: string | null
          pp_decided_by: string | null
          pp_decision: string | null
          public_key: string
          reason: string | null
          replacement_key: string | null
          replacement_name: string | null
          requested_by_app: string
          requested_by_email: string
          status: string
          toolio_decided_at: string | null
          toolio_decided_by: string | null
          toolio_decision: string | null
          updated_at: string
          vocab_emit_request: undefined | null
        }
        ComputedFields: "vocab_emit_request"
        Insert: {
          created_at?: string
          id?: string
          item_name: string
          pp_decided_at?: string | null
          pp_decided_by?: string | null
          pp_decision?: string | null
          public_key: string
          reason?: string | null
          replacement_key?: string | null
          replacement_name?: string | null
          requested_by_app: string
          requested_by_email: string
          status?: string
          toolio_decided_at?: string | null
          toolio_decided_by?: string | null
          toolio_decision?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          item_name?: string
          pp_decided_at?: string | null
          pp_decided_by?: string | null
          pp_decision?: string | null
          public_key?: string
          reason?: string | null
          replacement_key?: string | null
          replacement_name?: string | null
          requested_by_app?: string
          requested_by_email?: string
          status?: string
          toolio_decided_at?: string | null
          toolio_decided_by?: string | null
          toolio_decision?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocab_removal_requests_public_key_fkey"
            columns: ["public_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
          {
            foreignKeyName: "vocab_removal_requests_replacement_key_fkey"
            columns: ["replacement_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      vocab_structure_gaps: {
        Row: {
          detail: string
          entry_name: string | null
          family_key: string
          gap_kind: string
          id: string
          recorded_at: string
          step_key: string | null
          step_title: string | null
        }
        ComputedFields: never
        Insert: {
          detail: string
          entry_name?: string | null
          family_key: string
          gap_kind: string
          id?: string
          recorded_at?: string
          step_key?: string | null
          step_title?: string | null
        }
        Update: {
          detail?: string
          entry_name?: string | null
          family_key?: string
          gap_kind?: string
          id?: string
          recorded_at?: string
          step_key?: string | null
          step_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vocab_structure_gaps_family_key_fkey"
            columns: ["family_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
      vocab_term_proposals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          entity: string
          id: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key: string | null
          requested_by: string
          result_key: string | null
          status: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at: string
          vocab_emit_proposal: undefined | null
        }
        ComputedFields: "vocab_emit_proposal"
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          entity: string
          id?: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key?: string | null
          requested_by: string
          result_key?: string | null
          status?: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          entity?: string
          id?: string
          proposed_key?: string
          proposed_name?: string
          proposed_parent_key?: string | null
          requested_by?: string
          result_key?: string | null
          status?: string
          toolio_item_id?: string
          toolio_item_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocab_term_proposals_proposed_parent_key_fkey"
            columns: ["proposed_parent_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
          {
            foreignKeyName: "vocab_term_proposals_result_key_fkey"
            columns: ["result_key"]
            isOneToOne: false
            referencedRelation: "vocab_keys"
            referencedColumns: ["public_key"]
          },
        ]
      }
    }
    Views: {
      feature_requests_public: {
        Row: {
          admin_response: string | null
          category: string | null
          created_at: string | null
          description: string | null
          id: string | null
          priority_request: string | null
          roadmap_item_id: string | null
          status: string | null
          submitted_by: string | null
          title: string | null
          updated_at: string | null
          votes: number | null
        }
        ComputedFields: never
        Insert: {
          admin_response?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          priority_request?: string | null
          roadmap_item_id?: string | null
          status?: string | null
          submitted_by?: string | null
          title?: string | null
          updated_at?: string | null
          votes?: number | null
        }
        Update: {
          admin_response?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          priority_request?: string | null
          roadmap_item_id?: string | null
          status?: string | null
          submitted_by?: string | null
          title?: string | null
          updated_at?: string | null
          votes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "feature_requests_roadmap_item_id_fkey"
            columns: ["roadmap_item_id"]
            isOneToOne: false
            referencedRelation: "feature_roadmap"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_project_owner_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      acknowledge_project_run_assumptions: {
        Args: { p_run_id: string }
        Returns: number
      }
      apply_decision_details_to_phases_json: {
        Args: { p_decision_tree_config: Json; p_phases: Json }
        Returns: Json
      }
      assert_caller_owns_project_run: {
        Args: { p_run_id: string }
        Returns: string
      }
      attach_foundational_project: {
        Args: { p_child_project_id: string; p_foundation_project_id: string }
        Returns: Json
      }
      broken_risk_references: {
        Args: { p_project_id: string }
        Returns: {
          item_id: string
          item_kind: Database["public"]["Enums"]["risk_item_kind"]
          operation_step_id: string
          project_id: string
          risk_id: string
          risk_title: string
          source: string
          step_title: string
        }[]
      }
      can_caller_author_project: {
        Args: { p_project_id: string }
        Returns: boolean
      }
      can_caller_edit_project: {
        Args: { p_project_id: string }
        Returns: boolean
      }
      can_caller_read_template_risk_authoring: {
        Args: { p_project_id: string }
        Returns: boolean
      }
      can_manage_tool_variation_catalog: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      check_rate_limit: {
        Args: {
          identifier: string
          max_attempts?: number
          window_minutes?: number
        }
        Returns: boolean
      }
      cleanup_old_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      close_project_run_guarantee_claim_recovered: {
        Args: { p_claim_id: string }
        Returns: undefined
      }
      complete_project_owner_invitation: {
        Args: {
          p_invitation_id: string
          p_terms_version?: string
          p_user_agent?: string
        }
        Returns: Json
      }
      copy_draft_revision_workflow: {
        Args: { p_source_project_id: string; p_target_project_id: string }
        Returns: string
      }
      copy_draft_revision_workflow_internal: {
        Args: { p_source_project_id: string; p_target_project_id: string }
        Returns: string
      }
      copy_project_assumptions_to_run: {
        Args: { p_run_id: string }
        Returns: number
      }
      copy_project_quality_levels_to_run: {
        Args: { p_run_id: string }
        Returns: number
      }
      copy_template_risks_to_project_run: {
        Args: { p_project_run_id: string; p_template_project_id: string }
        Returns: number
      }
      create_default_home_for_user: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      create_project_run_snapshot: {
        Args: {
          p_home_id?: string
          p_plan_end_date?: string
          p_project_id: string
          p_run_name: string
          p_start_date?: string
          p_user_id: string
        }
        Returns: string
      }
      create_project_run_snapshot__legacy_v2rename:
        | {
            Args: {
              p_home_id?: string
              p_plan_end_date?: string
              p_run_name: string
              p_start_date?: string
              p_template_id: string
              p_user_id: string
            }
            Returns: string
          }
        | {
            Args: {
              p_home_id?: string
              p_plan_end_date?: string
              p_run_name: string
              p_start_date?: string
              p_template_id: string
              p_user_id: string
            }
            Returns: string
          }
      create_project_run_snapshot_internal: {
        Args: {
          p_home_id?: string
          p_plan_end_date?: string
          p_project_id: string
          p_run_name: string
          p_start_date?: string
          p_user_id: string
        }
        Returns: string
      }
      create_project_with_standard_foundation: {
        Args: {
          p_category?: string
          p_created_by?: string
          p_project_description: string
          p_project_name: string
        }
        Returns: string
      }
      create_standard_project: {
        Args: {
          p_description?: string
          p_icon?: string
          p_name: string
          p_user_id?: string
        }
        Returns: string
      }
      decide_project_run_guarantee_claim: {
        Args: {
          p_amount_cents: number
          p_claim_id: string
          p_decision: string
          p_note: string
          p_subscription_cap_cents: number
        }
        Returns: undefined
      }
      detach_foundational_project: {
        Args: { p_child_project_id: string }
        Returns: Json
      }
      detect_suspicious_activity: {
        Args: Record<PropertyKey, never>
        Returns: {
          risk_score: number
          suspicious_events: Json
          user_email: string
          user_id: string
        }[]
      }
      enhanced_rate_limit_check: {
        Args: {
          identifier: string
          max_attempts?: number
          operation_type: string
          window_minutes?: number
        }
        Returns: boolean
      }
      filter_hidden_operations_from_workflow: {
        Args: { p_project_id: string; p_workflow: Json }
        Returns: Json
      }
      get_beta_tile_analytics_payload: {
        Args: { p_signup_from: string; p_signup_to: string }
        Returns: Json
      }
      get_help_usage_status: {
        Args: { p_user_id?: string }
        Returns: {
          capped: boolean
          message_cap: number
          message_count: number
          period_end: string
          period_start: string
          remaining: number
        }[]
      }
      get_help_usage_status_internal: {
        Args: { p_user_id?: string }
        Returns: {
          capped: boolean
          message_cap: number
          message_count: number
          period_end: string
          period_start: string
          remaining: number
        }[]
      }
      get_operation_steps_json: {
        Args: { p_is_reference?: boolean; p_operation_id: string }
        Returns: Json
      }
      get_photos_by_project_type: {
        Args: Record<PropertyKey, never>
        Returns: {
          personal_count: number
          photo_count: number
          project_id: string
          project_partner_count: number
          public_count: number
          template_name: string
        }[]
      }
      get_photos_by_project_type_internal: {
        Args: Record<PropertyKey, never>
        Returns: {
          personal_count: number
          photo_count: number
          project_id: string
          project_partner_count: number
          public_count: number
          template_name: string
        }[]
      }
      get_planning_change_analytics_payload: {
        Args: { p_from?: string; p_project_ids?: string[]; p_to?: string }
        Returns: Json
      }
      get_project_guarantee_readiness: {
        Args: { p_project_id: string }
        Returns: Json
      }
      get_project_owner_invitation_by_token: {
        Args: { p_token: string }
        Returns: {
          expires_at: string
          id: string
          invited_email: string
          project_id: string
          project_name: string
          status: string
        }[]
      }
      get_project_run_guarantee_evidence: {
        Args: { p_run_id: string }
        Returns: Json
      }
      get_project_workflow_with_standards: {
        Args: { p_project_id: string }
        Returns: Json
      }
      get_rework_operation_json: {
        Args: { p_operation_id: string }
        Returns: Json
      }
      get_rework_paths_for_step: { Args: { p_step_id: string }; Returns: Json }
      get_standard_project_template: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          created_at: string
          description: string
          difficulty_level: string
          estimated_cost: string
          estimated_time: string
          icon: string
          id: string
          is_standard: boolean
          is_template: boolean
          name: string
          phases: Json
          tags: string[]
          updated_at: string
          user_id: string
          visibility: string
        }[]
      }
      get_standard_project_with_phases: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_step_stuck_aggregates: {
        Args: { p_step_id?: string; p_template_family: string }
        Returns: {
          event_count: number
          step_id: string
          triage_type: string
        }[]
      }
      get_user_profiles_for_role_management: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          full_name: string
          nickname: string
          roles: string[]
          user_id: string
        }[]
      }
      is_admin:
        | { Args: Record<PropertyKey, never>; Returns: boolean }
        | { Args: { check_user_id: string }; Returns: boolean }
      is_caller_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_public_catalog_project: {
        Args: { p_project_id: string }
        Returns: boolean
      }
      latest_published_in_family: {
        Args: { p_any_project_id: string }
        Returns: string
      }
      log_comprehensive_security_event: {
        Args: {
          p_additional_data?: Json
          p_description: string
          p_event_type: string
          p_ip_address?: string
          p_severity: string
          p_user_agent?: string
          p_user_email?: string
          p_user_id?: string
        }
        Returns: undefined
      }
      log_failed_login: {
        Args: {
          ip_addr?: string
          user_agent_string?: string
          user_email: string
        }
        Returns: undefined
      }
      mark_project_run_assumption_violated: {
        Args: { p_note: string; p_run_assumption_id: string }
        Returns: Json
      }
      notifications_notify_admins: {
        Args: {
          p_body: string
          p_metadata?: Json
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      notifications_notify_project_owners: {
        Args: {
          p_body: string
          p_metadata?: Json
          p_project_run_id: string
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      notifications_resolve_parent_project_id: {
        Args: { p_template_id: string }
        Returns: string
      }
      open_project_run_guarantee_claim: {
        Args: { p_description: string; p_goal: string; p_run_id: string }
        Returns: string
      }
      opt_in_project_run_guarantee: {
        Args: { p_run_id: string }
        Returns: string
      }
      phase_operation_project_id: {
        Args: { p_operation_id: string }
        Returns: string
      }
      project_family_root_id: {
        Args: { p_project_id: string }
        Returns: string
      }
      project_reaches_phase: {
        Args: { p_phase_id: string; p_project_id: string }
        Returns: boolean
      }
      project_run_is_covered: { Args: { p_run_id: string }; Returns: boolean }
      project_run_phases_array: { Args: { p_phases: Json }; Returns: Json }
      project_template_root_id: {
        Args: { p_project_id: string }
        Returns: string
      }
      rebuild_phases_json_from_project_phases: {
        Args: { p_project_id: string }
        Returns: Json
      }
      rebuild_phases_json_from_project_phases_internal: {
        Args: { p_project_id: string }
        Returns: Json
      }
      record_project_run_guarantee_event: {
        Args: {
          p_event_type: string
          p_note: string
          p_run_id: string
          p_step_id: string
        }
        Returns: string
      }
      record_trial_notification_shown: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      redeem_coupon_increment: {
        Args: { p_coupon_id: string }
        Returns: boolean
      }
      register_project_run_assumption_decisions: {
        Args: { p_decisions: Json; p_run_id: string }
        Returns: number
      }
      remap_id_array_via_map: {
        Args: { p_arr: Json; p_id_map: Json }
        Returns: Json
      }
      remap_id_text_via_map: {
        Args: { p_id: string; p_id_map: Json }
        Returns: string
      }
      remap_risk_item_reference: {
        Args: {
          p_kind: Database["public"]["Enums"]["risk_item_kind"]
          p_new_id: string
          p_old_id: string
          p_step_id: string
        }
        Returns: undefined
      }
      remap_scheduling_prerequisites_for_revision: {
        Args: { p_id_map: Json; p_prereqs: Json }
        Returns: Json
      }
      request_project_run_guarantee_refund: {
        Args: { p_claim_id: string }
        Returns: undefined
      }
      reset_project_revisions_preserve_latest: {
        Args: { p_project_id: string }
        Returns: string
      }
      set_project_operation_hidden: {
        Args: {
          p_hidden: boolean
          p_project_id: string
          p_source_operation_id: string
        }
        Returns: undefined
      }
      set_user_role_for_management: {
        Args: { p_new_role: string; p_user_id: string }
        Returns: undefined
      }
      snapshot_operation_instructions_to_run: {
        Args: { p_operation_id: string; p_run_id: string }
        Returns: number
      }
      stamp_last_chance_to_fix_on_phases: {
        Args: { p_phases: Json }
        Returns: Json
      }
      stamp_project_run_last_chance: {
        Args: { p_run_id: string }
        Returns: undefined
      }
      standard_foundation_project_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      step_risk_item_exists: {
        Args: {
          p_item_id: string
          p_kind: Database["public"]["Enums"]["risk_item_kind"]
          p_step: Omit<
            Database["public"]["Tables"]["operation_steps"]["Row"],
            Database["public"]["Tables"]["operation_steps"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      toolio_account_links: {
        Args: Record<PropertyKey, never>
        Returns: {
          toolio_email: string
          toolio_user_id: string
          user_email: string
          user_id: string
        }[]
      }
      toolio_find_user_id: { Args: { p_email: string }; Returns: string }
      toolio_link_account: {
        Args: {
          p_toolio_email: string
          p_toolio_user_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      toolio_served_run_stats: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      toolio_unlink_account: { Args: { p_user_id: string }; Returns: undefined }
      vocab_assert_caller: { Args: { p_app: string }; Returns: undefined }
      vocab_cancel_proposal: {
        Args: { p_proposal_id: string; p_requested_by: string }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          entity: string
          id: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key: string | null
          requested_by: string
          result_key: string | null
          status: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_term_proposals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_cancel_removal: {
        Args: { p_app: string; p_email: string; p_request_id: string }
        Returns: {
          created_at: string
          id: string
          item_name: string
          pp_decided_at: string | null
          pp_decided_by: string | null
          pp_decision: string | null
          public_key: string
          reason: string | null
          replacement_key: string | null
          replacement_name: string | null
          requested_by_app: string
          requested_by_email: string
          status: string
          toolio_decided_at: string | null
          toolio_decided_by: string | null
          toolio_decision: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_removal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_complete_removal: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      vocab_content_phase_id: { Args: { p_phase_id: string }; Returns: string }
      vocab_create_term: {
        Args: {
          p_category: string
          p_description: string
          p_email: string
          p_entity: string
          p_key: string
          p_name: string
          p_specialty_scale: number
        }
        Returns: Json
      }
      vocab_decide_proposal: {
        Args: {
          p_category: string
          p_decision: string
          p_email: string
          p_entity: string
          p_existing_key: string
          p_proposal_id: string
          p_specialty_scale: number
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          entity: string
          id: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key: string | null
          requested_by: string
          result_key: string | null
          status: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_term_proposals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_decide_proposal_internal: {
        Args: {
          p_category: string
          p_decision: string
          p_email: string
          p_entity: string
          p_existing_key: string
          p_proposal_id: string
          p_specialty_scale: number
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          entity: string
          id: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key: string | null
          requested_by: string
          result_key: string | null
          status: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_term_proposals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_decide_removal: {
        Args: {
          p_app: string
          p_decision: string
          p_email: string
          p_request_id: string
        }
        Returns: {
          created_at: string
          id: string
          item_name: string
          pp_decided_at: string | null
          pp_decided_by: string | null
          pp_decision: string | null
          public_key: string
          reason: string | null
          replacement_key: string | null
          replacement_name: string | null
          requested_by_app: string
          requested_by_email: string
          status: string
          toolio_decided_at: string | null
          toolio_decided_by: string | null
          toolio_decision: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_removal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_emit: {
        Args: { p_key: string; p_kind: string }
        Returns: undefined
      }
      vocab_emit_proposal: {
        Args: {
          p_proposal: Omit<
            Database["public"]["Tables"]["vocab_term_proposals"]["Row"],
            Database["public"]["Tables"]["vocab_term_proposals"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      vocab_emit_request: {
        Args: {
          p_request: Omit<
            Database["public"]["Tables"]["vocab_removal_requests"]["Row"],
            Database["public"]["Tables"]["vocab_removal_requests"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      vocab_family_current: { Args: { p_root: string }; Returns: string }
      vocab_family_structure: { Args: { p_family_key: string }; Returns: Json }
      vocab_item_name: { Args: { p_key: string }; Returns: string }
      vocab_kebab: { Args: { p_text: string }; Returns: string }
      vocab_library_term: {
        Args: { p_library_id: string }
        Returns: {
          is_core_with_variations: boolean
          item_name: string
          kind: string
          term_key: string
        }[]
      }
      vocab_map_entries: {
        Args: {
          p_entries: Json
          p_kind: string
          p_map: Json
          p_require_all: boolean
        }
        Returns: Json
      }
      vocab_map_owned_tools: {
        Args: { p_map: Json; p_owned: Json; p_require_all: boolean }
        Returns: Json
      }
      vocab_name_key: { Args: { p_name: string }; Returns: string }
      vocab_new_key: {
        Args: { p_entity: string; p_name: string }
        Returns: string
      }
      vocab_phase_sort_key: {
        Args: { p_rule: string; p_value: number }
        Returns: number
      }
      vocab_propose_term: {
        Args: {
          p_description: string
          p_entity: string
          p_item_id: string
          p_item_kind: string
          p_key: string
          p_name: string
          p_parent_key?: string
          p_requested_by: string
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          entity: string
          id: string
          proposed_key: string
          proposed_name: string
          proposed_parent_key: string | null
          requested_by: string
          result_key: string | null
          status: string
          toolio_item_id: string
          toolio_item_kind: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_term_proposals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_rebuild_family_tools: {
        Args: { p_root: string }
        Returns: undefined
      }
      vocab_record_structure_gaps: {
        Args: { p_family_key: string }
        Returns: undefined
      }
      vocab_request_removal: {
        Args: {
          p_app: string
          p_email: string
          p_key: string
          p_reason: string
          p_replacement_key: string
        }
        Returns: {
          created_at: string
          id: string
          item_name: string
          pp_decided_at: string | null
          pp_decided_by: string | null
          pp_decision: string | null
          public_key: string
          reason: string | null
          replacement_key: string | null
          replacement_name: string | null
          requested_by_app: string
          requested_by_email: string
          status: string
          toolio_decided_at: string | null
          toolio_decided_by: string | null
          toolio_decision: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "vocab_removal_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vocab_snapshot: { Args: Record<PropertyKey, never>; Returns: Json }
      vocab_step_item_resolution: {
        Args: { p_entry: Json; p_kind: string }
        Returns: Json
      }
      vocab_term_payload: { Args: { p_key: string }; Returns: Json }
      vocab_update_project_presentation: {
        Args: { p_fields: Json; p_key: string; p_updated_by?: string }
        Returns: Json
      }
      vocab_variation_key: {
        Args: { p_name: string; p_parent_key: string; p_sku: string }
        Returns: string
      }
      vocab_walk_phases: {
        Args: { p_map: Json; p_phases: Json; p_require_all: boolean }
        Returns: Json
      }
      vocab_walk_run_phases: {
        Args: { p_map: Json; p_phases: Json; p_require_all: boolean }
        Returns: Json
      }
    }
    Enums: {
      risk_item_kind:
        | "output"
        | "process_variable"
        | "instruction"
        | "material"
        | "tool"
        | "step"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      risk_item_kind: [
        "output",
        "process_variable",
        "instruction",
        "material",
        "tool",
        "step",
      ],
    },
  },
} as const
