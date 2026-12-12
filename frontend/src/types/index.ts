import { Language } from '../i18n/translations';

export interface AdminProfile {
  id: number;
  username: string;
  display_name: string;
  is_superuser: boolean;
  all_accounts: boolean;
  allowed_account_ids: number[];
  permissions: string[];
  totp_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface AdminUserRecord extends AdminProfile {
  is_active: boolean;
}

export interface HetznerAccount {
  id: number;
  name: string;
  description: string;
  token_masked: string;
  is_enabled: boolean;
  last_tested_at: string | null;
  last_test_ok: boolean | null;
  last_test_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServerSummary {
  id: number;
  account_id: number;
  account_name: string;
  name: string;
  status: string;
  server_type: string;
  server_type_description: string;
  cores: number;
  memory_gb: number;
  disk_gb: number;
  architecture: string;
  location: string;
  datacenter: string;
  ipv4: string | null;
  ipv6: string | null;
  image_name: string | null;
  image_description: string | null;
  backup_window: string | null;
  hourly_price_net: number;
  monthly_price_net: number;
  hourly_price_gross: number;
  monthly_price_gross: number;
  currency: string;
  outgoing_traffic: number;
  ingoing_traffic: number;
  included_traffic: number;
  total_traffic: number;
  traffic_usage_percent: number;
  traffic_overage_bytes: number;
  created: string;
  labels: Record<string, string>;
}

export interface BackgroundTaskItem {
  id: string;
  task_type: string;
  status: 'queued' | 'running' | 'success' | 'error';
  progress: number;
  step_message: string;
  account_id?: number;
  account_name: string;
  server_id?: number | null;
  server_name: string | null;
  hetzner_action_id?: number | null;
  result_data?: { server?: ServerSummary; upgrade_disk?: boolean; dry_run?: boolean } | null;
  error_message: string | null;
  created_at: string;
}

export interface ServerSpecSnapshot {
  name: string;
  description: string;
  cores: number;
  memory_gb: number;
  disk_gb: number;
  architecture: string;
  cpu_type: string;
  hourly_price_net: number;
  monthly_price_net: number;
  hourly_price_gross: number;
  monthly_price_gross: number;
  currency: string;
}

export interface UpgradeTargetOption {
  spec: ServerSpecSnapshot;
  compatible: boolean;
  incompatibility_reasons: string[];
  direction: 'upgrade' | 'downgrade' | 'lateral' | 'same';
  cores_diff: number;
  memory_gb_diff: number;
  disk_gb_diff: number;
  monthly_price_net_diff: number;
  monthly_price_gross_diff: number;
  available_in_location: boolean;
  requires_poweroff: boolean;
  disk_upgrade_possible: boolean;
  disk_upgrade_irreversible: boolean;
  warnings: string[];
}

export interface UpgradePreviewResponse {
  account_id: number;
  account_name: string;
  server_id: number;
  server_name: string;
  server_status: string;
  location: string;
  datacenter: string;
  current_disk_gb: number;
  current_spec: ServerSpecSnapshot;
  targets: UpgradeTargetOption[];
  price_disclaimer: string;
}

export interface AppSettings {
  language: Language;
  use_jalali_dates: boolean;
  use_persian_digits: boolean;
  default_ssh_allowed_cidr: string;
  auto_refresh_seconds: number;
  show_gross_prices: boolean;
  dry_run_mode: boolean;
  app_env: string;
}
