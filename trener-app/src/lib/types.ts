export type Role = 'trainer' | 'client';
export type ClientStatus = 'active' | 'paused' | 'archived';
export type Cooperation = 'personal' | 'online' | 'hybrid';
export type PlanStatus = 'draft' | 'published' | 'archived';
export type WeightState = 'raw' | 'cooked';

export interface Profile { id: string; role: Role; full_name: string | null; email: string | null }

export interface TrainerSettings {
  trainer_id: string; business_name: string | null;
  rule_missed_workouts: number | null; rule_checkin_overdue_days: number | null;
  rule_plan_end_days: number | null; rule_package_low: number | null; rule_payment_overdue: boolean;
  iban?: string | null; account_name?: string | null;
}

export interface CheckinQuestion { id: string; text: string }

export interface Client {
  id: string; trainer_id: string; user_id: string | null; full_name: string; email: string | null; phone: string | null;
  birth_date: string | null; height_cm: number | null; status: ClientStatus; cooperation: Cooperation;
  goal: string | null; experience: string | null; availability: string | null; equipment: string | null;
  limitations: string | null; food_preferences: string | null; allergies: string[]; intolerances: string[];
  mod_training: boolean; mod_nutrition: boolean; mod_checkins: boolean; mod_calendar: boolean;
  mod_messages: boolean; mod_progress: boolean;
  checkin_weekday: number; checkin_every_weeks: number; checkin_start: string; checkin_metrics: string[];
  checkin_questions: CheckinQuestion[]; invited_at: string | null; invite_token?: string | null; created_at: string;
  sex?: 'f' | 'm' | null; activity_level?: number | null; nutrition_goal?: 'lose' | 'maintain' | 'gain' | null; kcal_override?: number | null;
  photo_consent?: boolean;
}

export interface ClientNote { id: string; client_id: string; checkin_id: string | null; body: string; pinned: boolean; created_at: string }
export interface IntakeForm { id: string; client_id: string; status: 'sent' | 'submitted'; answers: Record<string, string>; sent_at: string; submitted_at: string | null }

export interface Exercise {
  id: string; trainer_id: string | null; name: string; muscle_group: string; equipment: string;
  video_url: string | null; instructions: string | null;
}

export interface TrainingPlan {
  id: string; trainer_id: string; client_id: string | null; is_template: boolean; name: string; description: string | null;
  start_date: string | null; weeks: number; training_days: number[]; status: PlanStatus; published_at: string | null;
  created_at: string; updated_at: string;
}

export interface PlanWorkout {
  id: string; plan_id: string; week: number; weekday: number; position: number; name: string; notes: string | null;
  scheduled_date: string | null;
}

export type GroupType = 'single' | 'superset' | 'circuit';
export interface WorkoutExercise {
  id: string; workout_id: string; exercise_id: string; position: number; group_type: GroupType; group_key: string | null;
  group_rounds: number | null; sets: number | null; reps: string | null; load_kg: number | null; load_note: string | null;
  rest_sec: number | null; tempo: string | null; rpe: number | null; rir: number | null; notes: string | null;
  video_url: string | null; substitute_exercise_id: string | null;
  set_details?: SetDetail[] | null;
  exercise?: Exercise; substitute?: Exercise | null;
}

export interface SetDetail { reps: string | null; load: number | null }

export interface PrescriptionSnapshot {
  name: string; notes: string | null; scheduled_date: string | null; week: number;
  exercises: Array<{ workout_exercise_id: string; exercise_id: string; name: string; group_type: GroupType; group_key: string | null;
    sets: number | null; reps: string | null; load_kg: number | null; load_note: string | null; rest_sec: number | null;
    tempo: string | null; rpe: number | null; rir: number | null; notes: string | null; set_details?: SetDetail[] | null }>;
}

export interface WorkoutLog {
  id: string; trainer_id: string; client_id: string; workout_id: string | null; workout_name: string | null; performed_on: string;
  completed: boolean; comment: string | null; feeling: number | null; video_path: string | null;
  prescription: PrescriptionSnapshot | null; created_at: string;
}

export interface SetLog {
  id: string; log_id: string; workout_exercise_id: string | null; exercise_id: string | null; exercise_name: string | null;
  set_no: number; reps: number | null; load_kg: number | null; rpe: number | null; note: string | null;
}

export interface Food {
  id: string; trainer_id: string | null; name: string; category: string | null; basis: '100g' | 'portion';
  portion_name: string | null; portion_grams: number | null; kcal: number | null; protein: number | null;
  fat: number | null; carbs: number | null; values_state: WeightState; cooked_ratio: number | null; allergens: string[];
}

export interface Recipe { id: string; name: string; servings: number; instructions: string | null; note: string | null }
export interface RecipeItem { id: string; recipe_id: string; food_id: string; grams: number; state: WeightState; position: number }

export interface MealPlan {
  id: string; trainer_id: string; client_id: string | null; is_template: boolean; name: string; mode: 'days' | 'targets' | 'both';
  status: PlanStatus; start_date: string | null; end_date: string | null;
  training_kcal: number | null; training_protein: number | null; training_fat: number | null; training_carbs: number | null;
  rest_kcal: number | null; rest_protein: number | null; rest_fat: number | null; rest_carbs: number | null;
  notes: string | null; published_at: string | null; updated_at: string;
}
export interface MealDay { id: string; plan_id: string; position: number; name: string; day_type: 'training' | 'rest'; weekdays: number[] }
export interface Meal {
  id: string; day_id: string; position: number; name: string; time_label: string | null; servings: number;
  instructions: string | null; note: string | null; alternative: string | null;
}
export interface MealItem {
  id: string; meal_id: string; food_id: string; grams: number; state: WeightState; position: number; note: string | null;
  substitute_food_id: string | null; substitute_grams: number | null;
}

export interface Checkin {
  id: string; trainer_id: string; client_id: string; period_date: string; submitted_at: string;
  weight_kg: number | null; waist_cm: number | null; hips_cm: number | null; chest_cm: number | null; arm_cm: number | null; thigh_cm: number | null;
  workouts_done: number | null; workouts_planned: number | null; diet_adherence: number | null;
  energy: number | null; hunger: number | null; sleep: number | null; stress: number | null; recovery: number | null;
  answers: Record<string, string>; client_note: string | null; trainer_reply: string | null; replied_at: string | null; reviewed_at: string | null;
}
export interface CheckinPhoto { id: string; checkin_id: string; path: string; pose: string | null }

export interface Message {
  id: string; trainer_id: string; client_id: string; sender_id: string; body: string; kind: 'message' | 'reminder';
  reminder_type: 'appointment' | 'checkin' | 'renewal' | null; read_at: string | null; created_at: string;
}
export interface Comment {
  id: string; client_id: string; author_id: string; target_type: 'workout' | 'exercise' | 'checkin'; target_id: string;
  body: string; read_at: string | null; created_at: string;
}
export interface MessageTemplate { id: string; title: string; body: string }

export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'rescheduled' | 'no_show';
export interface Appointment {
  id: string; trainer_id: string; client_id: string; kind: 'personal' | 'online' | 'progress'; starts_at: string; duration_min: number;
  status: AppointmentStatus; location: string | null; note: string | null; package_id: string | null; deducted: boolean;
}
export interface PackageUsage {
  id: string; client_id: string; kind: 'package' | 'monthly'; name: string; sessions_total: number | null;
  valid_from: string; valid_until: string | null; price_eur: number | null; active: boolean;
  sessions_used: number; sessions_left: number | null;
}
export interface Payment {
  id: string; client_id: string; package_id: string | null; amount_eur: number; description: string | null;
  period_month: string | null; due_date: string; status: 'unpaid' | 'paid' | 'cancelled'; paid_on: string | null; created_at: string;
  variable_symbol?: string | null;
}

export interface BodyMeasurement {
  id: string; trainer_id: string; client_id: string; measured_on: string; weight_kg: number | null; body_fat_pct: number | null;
  waist_cm: number | null; hips_cm: number | null; chest_cm: number | null; arm_cm: number | null; thigh_cm: number | null;
  note: string | null; created_at: string;
  inbody?: boolean; skeletal_muscle_kg?: number | null; fat_mass_kg?: number | null; total_body_water_l?: number | null;
  protein_kg?: number | null; minerals_kg?: number | null; visceral_fat_level?: number | null; bmr_kcal?: number | null;
  inbody_score?: number | null; whr?: number | null; ecw_tbw?: number | null;
  seg_lean?: Record<string, number | null> | null; seg_fat?: Record<string, number | null> | null; photo_path?: string | null;
}

export interface CalorieBurn {
  id: string; trainer_id: string; client_id: string; performed_on: string; kcal: number; minutes: number | null;
  activity: string | null; workout_log_id: string | null; created_at: string;
}
