export type ThemeName = "glass" | "calm" | "night";

export interface Profile {
  id: "me";
  name: string;
  age: number;
  sex: "male" | "female";
  heightCm: number;
  city: string;
  restingHr: number;
  maxHr: number;
  kcalTarget: number;
  kcalMin: number;
  kcalMax: number;
  kcalFloor?: number; // calories never suggested below this (default 2,100)
  proteinTarget: number;
  fatMin: number;
  rateMinKg: number; // kg/week loss
  rateMaxKg: number;
  initialTdee: number;
  scanAnchor: string; // a scan Saturday, YYYY-MM-DD; scans every 14 days from it
  creatineStart: string;
  gymSplit: string;
  notes: string;
  theme: ThemeName;
  stepsGoal: number;
  waterGoalL: number;
  carbCycling: boolean;
}

export interface Weight { id?: number; date: string; kg: number; example?: boolean }

export interface Scan {
  id?: number;
  date: string;
  time?: string; // HH:MM
  weight: number;
  fatKg?: number;
  fatPct?: number; // only used when fatKg unknown
  fatFreeKg?: number;
  muscleKg?: number;
  waterKg?: number;
  icwKg?: number;
  ecwKg?: number;
  boneKg?: number;
  visceral?: number;
  bmr?: number;
  tdee?: number;
  metabolicAge?: number;
  bmi?: number;
  smi?: number;
  legScore?: number;
  cellular?: number;
  cellularSeg?: Partial<Record<"lTorso" | "rTorso" | "lArm" | "rArm" | "lLeg" | "rLeg" | "lowerTorso", number>>;
  proteinPct?: number;
  physique?: string;
  muscleSeg?: Partial<Record<Seg, number>>;
  fatSeg?: Partial<Record<Seg, number>>;
  notes?: string;
  example?: boolean;
}
export type Seg = "lArm" | "rArm" | "lLeg" | "rLeg" | "core";

export interface CheckIn {
  date: string;
  sleepHours: number;
  sleepQuality: number; // 1-5
  soreness: number; // 1-5 (5 = very sore)
  energy: number; // 1-5
  rhr?: number;
  example?: boolean;
}

export interface Checklist {
  date: string;
  creatine?: boolean;
  water?: boolean;
  steps?: number;
  stepsDone?: boolean;
  example?: boolean;
}

export type MealName = "breakfast" | "lunch" | "preRun" | "postWorkout" | "dinner" | "snack";

export interface Macros { kcal: number; p: number; c: number; f: number }

export interface FoodItem extends Macros {
  id?: number;
  name: string;
  brand?: string;
  barcode?: string;
  serving: string; // e.g. "100 g", "1 egg"
  servingG?: number;
  favorite?: boolean;
  uses: number;
  lastUsed?: string;
  example?: boolean;
}

export interface SavedMeal { id?: number; name: string; items: (Macros & { name: string; qty: number; serving: string })[]; uses: number; lastUsed?: string }

export interface LogEntry extends Macros {
  id?: number;
  date: string;
  meal: MealName;
  name: string;
  qty: number; // multiplier of serving
  serving: string;
  foodId?: number;
  createdAt: number;
  example?: boolean;
}

export interface Exercise {
  id?: number;
  name: string;
  muscle: Muscle;
  secondary: Muscle[];
  equipment: "machine" | "cable" | "dumbbell" | "barbell" | "bodyweight" | "other";
  repMin: number;
  repMax: number;
  increment: number; // kg
  isometric?: boolean;
}

export type Muscle =
  | "chest" | "frontDelts" | "sideDelts" | "rearDelts" | "triceps" | "biceps" | "forearms"
  | "lats" | "upperBack" | "traps" | "lowerBack" | "abs" | "obliques"
  | "quads" | "hamstrings" | "glutes" | "adductors" | "calves" | "shins" | "hipFlexors";

export interface TemplateEx { exerciseId: number; sets: number }
export interface Template { id?: number; name: string; color: string; exercises: TemplateEx[] }

export interface WorkoutSet { exerciseId: number; weight: number; reps: number; rir: number; done: boolean; seconds?: number }
export interface Workout {
  id?: number;
  date: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  sets: WorkoutSet[];
  rpe?: number; // session RPE for load
  notes?: string;
  example?: boolean;
}

export interface HyroxStation { name: string; detail: string; sec: number }
export interface Hyrox { id?: number; date: string; stations: HyroxStation[]; totalSec: number; rpe: number; notes?: string; example?: boolean }

export type RunType = "easy" | "long" | "tempo" | "intervals" | "norwegian" | "race";
export interface Run {
  id?: number;
  date: string;
  km: number;
  sec: number;
  type: RunType;
  avgHr?: number;
  rpe: number;
  shoeId?: number;
  notes?: string;
  shinPain?: number; // 0-5
  example?: boolean;
  stravaId?: number; // imported from Strava (band → Mi Fitness → Strava)
  maxHr?: number;
  needsReview?: boolean; // imported: effort and shins not rated yet
}

export interface Shoe { id?: number; name: string; size: string; bought: string; price: number; role: string; startKm: number; retired?: boolean }

export interface Goal { id?: number; name: string; date: string; target: string; kind: "half" | "marathon" | "sprintTri" | "olympicTri" | "custom"; done?: boolean; icon: string; progress?: number; notes?: string }

export interface Photo { id?: number; date: string; pose: "front" | "side" | "back"; blob: Blob }

export interface DayPlan {
  date: string;
  gym?: string; // template name
  run?: { type: RunType; km: number; note?: string };
  hyrox?: boolean;
  rest?: boolean;
  note?: string;
  example?: boolean;
}

export interface CoachMsg { id?: number; kind: "review" | "chat"; role: "user" | "assistant"; text: string; date: string; createdAt: number; source: "ai" | "rules" }

export interface Meta { key: string; value: any }
