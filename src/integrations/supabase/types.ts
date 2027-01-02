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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_deletion_requests: {
        Row: {
          completed_at: string | null
          email_snapshot: string
          id: string
          requested_at: string
          scheduled_delete_at: string
          source: string
          status: string
          updated_at: string
          user_id: string
          warning_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          email_snapshot: string
          id?: string
          requested_at?: string
          scheduled_delete_at: string
          source: string
          status?: string
          updated_at?: string
          user_id: string
          warning_sent_at?: string | null
        }
        Update: {
          completed_at?: string | null
          email_snapshot?: string
          id?: string
          requested_at?: string
          scheduled_delete_at?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
          warning_sent_at?: string | null
        }
        Relationships: []
      }
      account_lifecycle_activity: {
        Row: {
          email_snapshot: string
          last_active_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_snapshot: string
          last_active_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          email_snapshot?: string
          last_active_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_lifecycle_outbox: {
        Row: {
          created_at: string
          due_at: string
          email: string
          event_type: string
          id: number
          sent_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_at?: string
          email: string
          event_type: string
          id?: never
          sent_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          due_at?: string
          email?: string
          event_type?: string
          id?: never
          sent_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      auth_email_cooldowns: {
        Row: {
          attempts: number
          next_allowed_at: string | null
          normalized_email: string
          purpose: string
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          next_allowed_at?: string | null
          normalized_email: string
          purpose: string
          updated_at?: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          next_allowed_at?: string | null
          normalized_email?: string
          purpose?: string
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      campaign_delivery_history: {
        Row: {
          body_hash: string
          campaign_id: string | null
          gmail_profile_email: string | null
          id: string
          recipient_email: string
          sent_at: string
          subject: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body_hash: string
          campaign_id?: string | null
          gmail_profile_email?: string | null
          id?: string
          recipient_email: string
          sent_at?: string
          subject: string
          user_id: string
        }
        Update: {
          body_hash?: string
          campaign_id?: string | null
          gmail_profile_email?: string | null
          id?: string
          recipient_email?: string
          sent_at?: string
          subject?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_delivery_history_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_recipients: {
        Row: {
          attempts: number
          campaign_id: string
          created_at: string
          email: string
          id: string
          last_error: string | null
          message_body: string | null
          message_subject: string | null
          next_attempt_at: string
          recipient_name: string | null
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          campaign_id: string
          created_at?: string
          email: string
          id?: string
          last_error?: string | null
          message_body?: string | null
          message_subject?: string | null
          next_attempt_at?: string
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          campaign_id?: string
          created_at?: string
          email?: string
          id?: string
          last_error?: string | null
          message_body?: string | null
          message_subject?: string | null
          next_attempt_at?: string
          recipient_name?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          approved_at: string | null
          body: string
          completed_at: string | null
          created_at: string
          delay_seconds: number
          failed_count: number
          id: string
          last_error: string | null
          name: string
          next_run_at: string
          paused_at: string | null
          permanent_send_protection: boolean
          preferred_profile_id: string | null
          rex_monitored: boolean
          scheduled_at: string | null
          sent_count: number
          started_at: string | null
          status: string
          subject: string
          total_recipients: number
          updated_at: string
          user_id: string
          worker_lease_token: string | null
          worker_lease_until: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          body: string
          completed_at?: string | null
          created_at?: string
          delay_seconds?: number
          failed_count?: number
          id?: string
          last_error?: string | null
          name: string
          next_run_at?: string
          paused_at?: string | null
          permanent_send_protection?: boolean
          preferred_profile_id?: string | null
          rex_monitored?: boolean
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          subject: string
          total_recipients?: number
          updated_at?: string
          user_id: string
          worker_lease_token?: string | null
          worker_lease_until?: string | null
        }
        Update: {
          approved_at?: string | null
          body?: string
          completed_at?: string | null
          created_at?: string
          delay_seconds?: number
          failed_count?: number
          id?: string
          last_error?: string | null
          name?: string
          next_run_at?: string
          paused_at?: string | null
          permanent_send_protection?: boolean
          preferred_profile_id?: string | null
          rex_monitored?: boolean
          scheduled_at?: string | null
          sent_count?: number
          started_at?: string | null
          status?: string
          subject?: string
          total_recipients?: number
          updated_at?: string
          user_id?: string
          worker_lease_token?: string | null
          worker_lease_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_preferred_profile_id_fkey"
            columns: ["preferred_profile_id"]
            isOneToOne: false
            referencedRelation: "gmail_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_hidden: {
        Row: {
          created_at: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          message_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_hidden_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string | null
          connection_id: string
          created_at: string
          deleted_at: string | null
          delivered_at: string | null
          edited_at: string | null
          id: string
          image_path: string | null
          kind: string
          read_at: string | null
          reply_to: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          connection_id: string
          created_at?: string
          deleted_at?: string | null
          delivered_at?: string | null
          edited_at?: string | null
          id?: string
          image_path?: string | null
          kind?: string
          read_at?: string | null
          reply_to?: string | null
          sender_id: string
        }
        Update: {
          body?: string | null
          connection_id?: string
          created_at?: string
          deleted_at?: string | null
          delivered_at?: string | null
          edited_at?: string | null
          id?: string
          image_path?: string | null
          kind?: string
          read_at?: string | null
          reply_to?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_profiles: {
        Row: {
          display_name: string
          eligible: boolean
          updated_at: string
          user_id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          display_name: string
          eligible?: boolean
          updated_at?: string
          user_id: string
          username: string
        }
        Update: {
          display_name?: string
          eligible?: boolean
          updated_at?: string
          user_id?: string
          username?: string
        }
        Relationships: []
      }
      company_team_notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      company_team_seats: {
        Row: {
          accepted_at: string | null
          created_at: string
          id: string
          invite_token: string
          member_email: string
          member_user_id: string | null
          owner_user_id: string
          revoked_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invite_token: string
          member_email: string
          member_user_id?: string | null
          owner_user_id: string
          revoked_at?: string | null
          status?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invite_token?: string
          member_email?: string
          member_user_id?: string | null
          owner_user_id?: string
          revoked_at?: string | null
          status?: string
        }
        Relationships: []
      }
      connection_requests: {
        Row: {
          created_at: string
          id: string
          receiver_id: string
          responded_at: string | null
          sender_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          receiver_id: string
          responded_at?: string | null
          sender_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          receiver_id?: string
          responded_at?: string | null
          sender_id?: string
          status?: string
        }
        Relationships: []
      }
      connections: {
        Row: {
          created_at: string
          id: string
          user_a: string
          user_b: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_a: string
          user_b: string
        }
        Update: {
          created_at?: string
          id?: string
          user_a?: string
          user_b?: string
        }
        Relationships: []
      }
      gmail_connect_attempts: {
        Row: {
          completed_at: string | null
          created_at: string
          email: string | null
          id: string
          message: string | null
          redirect_uri: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          email?: string | null
          id: string
          message?: string | null
          redirect_uri?: string | null
          status?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string | null
          redirect_uri?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      gmail_identity_send_events: {
        Row: {
          email_key: string
          id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          email_key: string
          id?: string
          sent_at?: string
        }
        Update: {
          email_key?: string
          id?: string
          sent_at?: string
        }
        Relationships: []
      }
      gmail_identity_send_reservations: {
        Row: {
          created_at: string
          email_key: string
          expires_at: string
          id: string
          recipient_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_key: string
          expires_at: string
          id: string
          recipient_count: number
        }
        Update: {
          created_at?: string
          email_key?: string
          expires_at?: string
          id?: string
          recipient_count?: number
        }
        Relationships: []
      }
      gmail_identity_usage: {
        Row: {
          created_at: string
          daily_limit: number
          email_key: string
          exhausted_until: string | null
          sent_count: number
          sent_date: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_limit?: number
          email_key: string
          exhausted_until?: string | null
          sent_count?: number
          sent_date?: string
          window_started_at?: string
        }
        Update: {
          created_at?: string
          daily_limit?: number
          email_key?: string
          exhausted_until?: string | null
          sent_count?: number
          sent_date?: string
          window_started_at?: string
        }
        Relationships: []
      }
      gmail_profiles: {
        Row: {
          account_email: string
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          email_key: string
          gateway_identity: string | null
          id: string
          position: number
          slot: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_email: string
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          email_key: string
          gateway_identity?: string | null
          id?: string
          position?: number
          slot?: number
          user_id: string
        }
        Update: {
          account_email?: string
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          email_key?: string
          gateway_identity?: string | null
          id?: string
          position?: number
          slot?: number
          user_id?: string
        }
        Relationships: []
      }
      gmail_project_quota_state: {
        Row: {
          project_key: string
          reason: string | null
          resume_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          project_key: string
          reason?: string | null
          resume_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          project_key?: string
          reason?: string | null
          resume_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          activated_at: string | null
          amount_kobo: number
          created_at: string
          id: string
          plan: string
          reference: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          amount_kobo: number
          created_at?: string
          id?: string
          plan: string
          reference: string
          status?: string
          user_id: string
        }
        Update: {
          activated_at?: string | null
          amount_kobo?: number
          created_at?: string
          id?: string
          plan?: string
          reference?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      rex_action_approvals: {
        Row: {
          approved_at: string | null
          created_at: string
          executed_at: string | null
          expires_at: string
          id: string
          plan: NonNullable<Json>
          plan_hash: string
          request_id: string
          result: Json | null
          status: string
          summary: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          created_at?: string
          executed_at?: string | null
          expires_at: string
          id?: string
          plan: NonNullable<Json>
          plan_hash: string
          request_id: string
          result?: Json | null
          status?: string
          summary?: string
          title: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          created_at?: string
          executed_at?: string | null
          expires_at?: string
          id?: string
          plan?: NonNullable<Json>
          plan_hash?: string
          request_id?: string
          result?: Json | null
          status?: string
          summary?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      rex_dynamic_feature_data: {
        Row: {
          data: NonNullable<Json>
          feature_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          feature_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          feature_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rex_dynamic_feature_data_feature_id_fkey"
            columns: ["feature_id"]
            isOneToOne: true
            referencedRelation: "rex_dynamic_features"
            referencedColumns: ["id"]
          },
        ]
      }
      rex_dynamic_features: {
        Row: {
          blueprint: NonNullable<Json>
          created_at: string
          description: string
          id: string
          name: string
          published_at: string | null
          slug: string
          status: string
          updated_at: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          blueprint?: NonNullable<Json>
          created_at?: string
          description?: string
          id?: string
          name: string
          published_at?: string | null
          slug: string
          status?: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          blueprint?: NonNullable<Json>
          created_at?: string
          description?: string
          id?: string
          name?: string
          published_at?: string | null
          slug?: string
          status?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      rex_events: {
        Row: {
          action_id: string | null
          correlation_id: string | null
          created_at: string
          detail: string | null
          event_key: string | null
          id: string
          kind: string
          metadata: NonNullable<Json>
          occurred_at: string
          resolved_at: string | null
          severity: string
          source: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          correlation_id?: string | null
          created_at?: string
          detail?: string | null
          event_key?: string | null
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          resolved_at?: string | null
          severity?: string
          source?: string
          title: string
          user_id: string
        }
        Update: {
          action_id?: string | null
          correlation_id?: string | null
          created_at?: string
          detail?: string | null
          event_key?: string | null
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          resolved_at?: string | null
          severity?: string
          source?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rex_events_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "rex_action_approvals"
            referencedColumns: ["id"]
          },
        ]
      }
      rex_personal_destinations: {
        Row: {
          created_at: string
          description: string
          id: string
          layout: NonNullable<Json>
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          layout?: NonNullable<Json>
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          layout?: NonNullable<Json>
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      send_events: {
        Row: {
          id: string
          mode: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          mode: string
          sent_at?: string
          user_id: string
        }
        Update: {
          id?: string
          mode?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      team_gmail_profile_reservations: {
        Row: {
          created_at: string
          expires_at: string
          owner_user_id: string
          reservation_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          owner_user_id: string
          reservation_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          owner_user_id?: string
          reservation_id?: string
          user_id?: string
        }
        Relationships: []
      }
      team_seats: {
        Row: {
          accepted_at: string | null
          created_at: string
          id: string
          invite_token: string
          max_gmail_profiles: number
          member_email: string
          member_user_id: string | null
          owner_user_id: string
          share_snippets: boolean
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invite_token: string
          max_gmail_profiles?: number
          member_email: string
          member_user_id?: string | null
          owner_user_id: string
          share_snippets?: boolean
          status?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          invite_token?: string
          max_gmail_profiles?: number
          member_email?: string
          member_user_id?: string | null
          owner_user_id?: string
          share_snippets?: boolean
          status?: string
        }
        Relationships: []
      }
      user_billing: {
        Row: {
          created_at: string
          plan: string
          plan_started_at: string | null
          promo_started_at: string
          registered_at: string
          subscribed_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan?: string
          plan_started_at?: string | null
          promo_started_at?: string
          registered_at?: string
          subscribed_until?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          plan?: string
          plan_started_at?: string | null
          promo_started_at?: string
          registered_at?: string
          subscribed_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_data_erasure_requests: {
        Row: {
          confirmed_at: string | null
          expires_at: string
          requested_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          expires_at: string
          requested_at?: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          confirmed_at?: string | null
          expires_at?: string
          requested_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_presence: {
        Row: {
          last_seen: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen?: string
          user_id: string
        }
        Update: {
          last_seen?: string
          user_id?: string
        }
        Relationships: []
      }
      workspace_campaign_recipients: {
        Row: {
          attempts: number
          campaign_id: string
          claim_expires_at: string | null
          claim_token: string | null
          created_at: string
          gmail_message_id: string | null
          gmail_profile_email: string | null
          id: string
          last_error: string | null
          normalized_email: string | null
          recipient_email: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          campaign_id: string
          claim_expires_at?: string | null
          claim_token?: string | null
          created_at?: string
          gmail_message_id?: string | null
          gmail_profile_email?: string | null
          id?: string
          last_error?: string | null
          normalized_email?: never
          recipient_email: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          campaign_id?: string
          claim_expires_at?: string | null
          claim_token?: string | null
          created_at?: string
          gmail_message_id?: string | null
          gmail_profile_email?: string | null
          id?: string
          last_error?: string | null
          normalized_email?: never
          recipient_email?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "workspace_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_campaigns: {
        Row: {
          body: string
          campaign_hash: string
          created_at: string
          id: string
          last_mode: string
          recipient_count: number
          sent_count: number
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          campaign_hash: string
          created_at?: string
          id?: string
          last_mode?: string
          recipient_count?: number
          sent_count?: number
          status?: string
          subject?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          campaign_hash?: string
          created_at?: string
          id?: string
          last_mode?: string
          recipient_count?: number
          sent_count?: number
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workspace_send_allowance_locks: {
        Row: {
          owner_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          owner_user_id: string
          updated_at?: string
        }
        Update: {
          owner_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_send_allowance_reservations: {
        Row: {
          actor_user_id: string
          created_at: string
          expires_at: string
          id: string
          owner_user_id: string
          recipient_count: number
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          created_at?: string
          expires_at: string
          id: string
          owner_user_id: string
          recipient_count: number
        }
        Update: {
          actor_user_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          owner_user_id?: string
          recipient_count?: number
        }
        Relationships: []
      }
      inbox_notification_state: {
        Row: {
          user_id: string
          known_message_ids: Json
          pending_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
          known_message_ids?: Json
          pending_count?: number
          updated_at?: string
        }
        Update: {
          user_id?: string
          known_message_ids?: Json
          pending_count?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cancel_account_deletion: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cancel_user_data_erasure: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      chat_is_connection_member: {
        Args: { p_connection_id: string }
        Returns: boolean
      }
      claim_campaign_recipients: {
        Args: { p_campaign_id: string; p_limit?: number; p_now?: string }
        Returns: {
          attempts: number
          campaign_id: string
          created_at: string
          email: string
          id: string
          last_error: string | null
          message_body: string | null
          message_subject: string | null
          next_attempt_at: string
          recipient_name: string | null
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "campaign_recipients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_due_campaigns:
        | {
            Args: {
              p_campaign_id?: string
              p_lease_seconds?: number
              p_limit?: number
              p_max_concurrent?: number
              p_now?: string
            }
            Returns: {
              approved_at: string | null
              body: string
              completed_at: string | null
              created_at: string
              delay_seconds: number
              failed_count: number
              id: string
              last_error: string | null
              name: string
              next_run_at: string
              paused_at: string | null
              permanent_send_protection: boolean
              preferred_profile_id: string | null
              rex_monitored: boolean
              scheduled_at: string | null
              sent_count: number
              started_at: string | null
              status: string
              subject: string
              total_recipients: number
              updated_at: string
              user_id: string
              worker_lease_token: string | null
              worker_lease_until: string | null
            }[]
            SetofOptions: {
              from: "*"
              to: "campaigns"
              isOneToOne: false
              isSetofReturn: true
            }
          }
        | {
            Args: {
              p_campaign_id: string
              p_lease_seconds: number
              p_limit: number
              p_now: string
            }
            Returns: {
              approved_at: string | null
              body: string
              completed_at: string | null
              created_at: string
              delay_seconds: number
              failed_count: number
              id: string
              last_error: string | null
              name: string
              next_run_at: string
              paused_at: string | null
              permanent_send_protection: boolean
              preferred_profile_id: string | null
              rex_monitored: boolean
              scheduled_at: string | null
              sent_count: number
              started_at: string | null
              status: string
              subject: string
              total_recipients: number
              updated_at: string
              user_id: string
              worker_lease_token: string | null
              worker_lease_until: string | null
            }[]
            SetofOptions: {
              from: "*"
              to: "campaigns"
              isOneToOne: false
              isSetofReturn: true
            }
          }
      claim_workspace_campaign_recipient: {
        Args: {
          p_campaign_id: string
          p_lease_seconds?: number
          p_recipient_email: string
        }
        Returns: {
          attempts: number
          campaign_id: string
          claim_expires_at: string | null
          claim_token: string | null
          created_at: string
          gmail_message_id: string | null
          gmail_profile_email: string | null
          id: string
          last_error: string | null
          normalized_email: string | null
          recipient_email: string
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "workspace_campaign_recipients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_workspace_campaign_recipient_batch: {
        Args: {
          p_campaign_id: string
          p_lease_seconds?: number
          p_recipient_emails: string[]
        }
        Returns: {
          attempts: number
          campaign_id: string
          claim_expires_at: string | null
          claim_token: string | null
          created_at: string
          gmail_message_id: string | null
          gmail_profile_email: string | null
          id: string
          last_error: string | null
          normalized_email: string | null
          recipient_email: string
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "workspace_campaign_recipients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_workspace_campaign_recipients: {
        Args: {
          p_campaign_id: string
          p_lease_seconds?: number
          p_limit?: number
        }
        Returns: {
          attempts: number
          campaign_id: string
          claim_expires_at: string | null
          claim_token: string | null
          created_at: string
          gmail_message_id: string | null
          gmail_profile_email: string | null
          id: string
          last_error: string | null
          normalized_email: string | null
          recipient_email: string
          sent_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "workspace_campaign_recipients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      clear_expired_gmail_project_quota_state: {
        Args: Record<PropertyKey, never>
        Returns: {
          reason: string
          resume_at: string
          status: string
          updated_at: string
        }[]
      }
      clear_my_auth_email_cooldowns: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      commit_gmail_identity_send_reservation: {
        Args: { p_reservation_id: string }
        Returns: {
          daily_limit: number
          exhausted: boolean
          used: number
        }[]
      }
      commit_workspace_send_allowance: {
        Args: { p_mode: string; p_reservation_id: string }
        Returns: number
      }
      complete_due_account_deletions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      confirm_user_data_erasure: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      consume_auth_email_cooldown: {
        Args: { p_email: string; p_purpose: string }
        Returns: {
          allowed: boolean
          attempts: number
          next_allowed_at: string
          retry_after_seconds: number
        }[]
      }
      create_company_team_invite: {
        Args: {
          p_invite_token: string
          p_member_email: string
          p_owner_user_id: string
        }
        Returns: Json
      }
      create_team_hotspot_invite: {
        Args: {
          p_invite_token: string
          p_max_gmail_profiles: number
          p_member_email: string
          p_owner_user_id: string
          p_plan_limit: number
        }
        Returns: Json
      }
      delete_chat_message_everyone: {
        Args: { _id: string }
        Returns: undefined
      }
      edit_chat_message: {
        Args: { _body: string; _id: string }
        Returns: undefined
      }
      enqueue_account_lifecycle_notices: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_campaign_workspace_summary: {
        Args: { p_user_id: string }
        Returns: Json
      }
      get_gmail_identity_usage: {
        Args: { p_email_keys: string[] }
        Returns: {
          daily_limit: number
          email_key: string
          exhausted_until: string
          sent_count: number
          sent_date: string
          window_started_at: string
        }[]
      }
      hide_chat_message: { Args: { _id: string }; Returns: undefined }
      mark_account_active: {
        Args: { p_email: string; p_user_id: string }
        Returns: undefined
      }
      mark_chat_delivered: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mark_chat_read: { Args: { _cid: string }; Returns: undefined }
      mark_gmail_identity_exhausted: {
        Args: { p_cooldown_seconds?: number; p_email_key: string }
        Returns: string
      }
      record_gmail_identity_send: {
        Args: { p_email_key: string }
        Returns: {
          daily_limit: number
          exhausted: boolean
          used: number
        }[]
      }
      record_gmail_identity_send_batch: {
        Args: { p_count: number; p_email_key: string }
        Returns: {
          daily_limit: number
          exhausted: boolean
          used: number
        }[]
      }
      refresh_workspace_campaign_counts: {
        Args: { p_campaign_id: string }
        Returns: {
          body: string
          campaign_hash: string
          created_at: string
          id: string
          last_mode: string
          recipient_count: number
          sent_count: number
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "workspace_campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      release_gmail_identity_send_reservation: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      release_workspace_send_allowance: {
        Args: { p_reservation_id: string }
        Returns: boolean
      }
      request_account_deletion: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      reserve_gmail_identity_send_capacity: {
        Args: {
          p_email_key: string
          p_lease_seconds?: number
          p_recipient_count: number
          p_reservation_id: string
        }
        Returns: boolean
      }
      reserve_team_gmail_profile_slot: {
        Args: {
          p_owner_user_id: string
          p_personal_limit: number
          p_plan_limit: number
          p_reservation_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      reserve_workspace_send_allowance: {
        Args: {
          p_actor_user_id: string
          p_allowance: number
          p_lease_seconds?: number
          p_owner_user_id: string
          p_period_start: string
          p_recipient_count: number
          p_reservation_id: string
          p_user_ids: string[]
        }
        Returns: boolean
      }
      revoke_team_hotspot_seat: {
        Args: { p_owner_user_id: string; p_seat_id: string }
        Returns: boolean
      }
      set_gmail_project_quota_state: {
        Args: { p_reason?: string; p_resume_at?: string; p_status: string }
        Returns: {
          reason: string
          resume_at: string
          status: string
          updated_at: string
        }[]
      }
      start_user_data_erasure: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      update_team_hotspot_gmail_allocation: {
        Args: {
          p_max_gmail_profiles: number
          p_owner_user_id: string
          p_plan_limit: number
          p_seat_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
