import type { Exercise, Muscle } from "../db/types";

type E = Omit<Exercise, "id">;
const ex = (name: string, muscle: Muscle, secondary: Muscle[], equipment: Exercise["equipment"], repMin: number, repMax: number, increment = 2.5, isometric = false): E => ({ name, muscle, secondary, equipment, repMin, repMax, increment, isometric });

// Machine-friendly library, roughly in the spirit of evidence-based hypertrophy programs.
export const EXERCISES: E[] = [
  // Push
  ex("Machine Chest Press", "chest", ["frontDelts", "triceps"], "machine", 6, 10, 5),
  ex("Incline Machine Press", "chest", ["frontDelts", "triceps"], "machine", 8, 12, 5),
  ex("Pec Deck Fly", "chest", [], "machine", 10, 15, 2.5),
  ex("Cable Crossover (low to high)", "chest", ["frontDelts"], "cable", 12, 15, 2.5),
  ex("Machine Shoulder Press", "frontDelts", ["triceps", "sideDelts"], "machine", 6, 10, 5),
  ex("Cable Lateral Raise", "sideDelts", [], "cable", 12, 20, 1.25),
  ex("Machine Lateral Raise", "sideDelts", [], "machine", 12, 20, 2.5),
  ex("Triceps Pushdown (rope)", "triceps", [], "cable", 10, 15, 2.5),
  ex("Overhead Cable Triceps Extension", "triceps", [], "cable", 10, 15, 2.5),
  ex("Assisted Dip", "chest", ["triceps", "frontDelts"], "machine", 8, 12, 5),
  // Pull
  ex("Lat Pulldown", "lats", ["biceps", "upperBack"], "cable", 8, 12, 5),
  ex("Assisted Pull-up", "lats", ["biceps", "upperBack"], "machine", 6, 10, 5),
  ex("Chest-Supported Machine Row", "upperBack", ["lats", "rearDelts", "biceps"], "machine", 8, 12, 5),
  ex("Seated Cable Row", "upperBack", ["lats", "biceps"], "cable", 8, 12, 5),
  ex("Single-Arm Cable Pulldown", "lats", [], "cable", 10, 15, 2.5),
  ex("Reverse Pec Deck", "rearDelts", ["upperBack"], "machine", 12, 20, 2.5),
  ex("Face Pull", "rearDelts", ["upperBack", "traps"], "cable", 12, 20, 2.5),
  ex("Machine Preacher Curl", "biceps", [], "machine", 8, 12, 2.5),
  ex("Bayesian Cable Curl", "biceps", [], "cable", 10, 15, 1.25),
  ex("Hammer Curl", "biceps", ["forearms"], "dumbbell", 8, 12, 2),
  ex("Back Extension", "lowerBack", ["glutes", "hamstrings"], "machine", 10, 15, 5),
  // Legs
  ex("Leg Press", "quads", ["glutes", "adductors"], "machine", 8, 12, 10),
  ex("Hack Squat", "quads", ["glutes"], "machine", 6, 10, 5),
  ex("Leg Extension", "quads", [], "machine", 10, 15, 5),
  ex("Seated Leg Curl", "hamstrings", [], "machine", 10, 15, 5),
  ex("Lying Leg Curl", "hamstrings", [], "machine", 10, 15, 5),
  ex("Romanian Deadlift (Smith)", "hamstrings", ["glutes", "lowerBack"], "machine", 8, 12, 5),
  ex("Hip Thrust Machine", "glutes", ["hamstrings"], "machine", 8, 12, 10),
  ex("Hip Adduction Machine", "adductors", [], "machine", 10, 15, 5),
  ex("Standing Calf Raise", "calves", [], "machine", 8, 12, 5),
  ex("Seated Calf Raise", "calves", [], "machine", 10, 15, 5),
  ex("Cable Crunch", "abs", ["obliques"], "cable", 10, 15, 2.5),
  ex("Hanging Knee Raise", "abs", ["hipFlexors"], "bodyweight", 10, 15, 0),
  // Runner legs: shins, ankles, knees, hip flexors; isometric + strength + explosive
  ex("Spanish Squat Hold (isometric, sec)", "quads", ["glutes"], "bodyweight", 30, 45, 0, true),
  ex("Wall Sit (isometric, sec)", "quads", [], "bodyweight", 30, 60, 0, true),
  ex("Tibialis Raise", "shins", [], "bodyweight", 15, 25, 0),
  ex("Single-Leg Calf Raise (Smith)", "calves", [], "machine", 8, 12, 2.5),
  ex("Soleus Hold, bent knee (isometric, sec)", "calves", [], "machine", 30, 45, 0, true),
  ex("Bulgarian Split Squat", "quads", ["glutes", "adductors"], "dumbbell", 8, 12, 2),
  ex("Nordic Curl (assisted)", "hamstrings", [], "bodyweight", 4, 8, 0),
  ex("Cable Hip Flexor March", "hipFlexors", ["abs"], "cable", 10, 15, 2.5),
  ex("Copenhagen Plank (sec)", "adductors", ["obliques"], "bodyweight", 20, 40, 0, true),
  ex("Pogo Hops (contacts)", "calves", ["shins"], "bodyweight", 20, 30, 0),
  ex("Box Jump", "quads", ["glutes", "calves"], "bodyweight", 4, 6, 0),
  ex("Single-Leg Bounds", "glutes", ["calves", "quads"], "bodyweight", 5, 8, 0),
];

export const TEMPLATES: { name: string; color: string; ex: [string, number][] }[] = [
  { name: "Push", color: "#9B7BFF", ex: [["Machine Chest Press", 3], ["Incline Machine Press", 3], ["Machine Shoulder Press", 2], ["Cable Lateral Raise", 3], ["Pec Deck Fly", 2], ["Triceps Pushdown (rope)", 2], ["Overhead Cable Triceps Extension", 2]] },
  { name: "Pull", color: "#7C8CFF", ex: [["Lat Pulldown", 3], ["Chest-Supported Machine Row", 3], ["Single-Arm Cable Pulldown", 2], ["Reverse Pec Deck", 2], ["Face Pull", 2], ["Machine Preacher Curl", 2], ["Bayesian Cable Curl", 2]] },
  { name: "Legs", color: "#B37BFF", ex: [["Hack Squat", 3], ["Romanian Deadlift (Smith)", 3], ["Leg Extension", 2], ["Seated Leg Curl", 3], ["Hip Adduction Machine", 2], ["Standing Calf Raise", 3], ["Cable Crunch", 2]] },
  { name: "Runner Legs", color: "#FF8A3D", ex: [["Spanish Squat Hold (isometric, sec)", 3], ["Tibialis Raise", 3], ["Single-Leg Calf Raise (Smith)", 3], ["Soleus Hold, bent knee (isometric, sec)", 3], ["Bulgarian Split Squat", 3], ["Nordic Curl (assisted)", 2], ["Cable Hip Flexor March", 2], ["Copenhagen Plank (sec)", 2], ["Pogo Hops (contacts)", 3], ["Box Jump", 3]] },
];

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: "Chest", frontDelts: "Front delts", sideDelts: "Side delts", rearDelts: "Rear delts", triceps: "Triceps", biceps: "Biceps", forearms: "Forearms",
  lats: "Lats", upperBack: "Upper back", traps: "Traps", lowerBack: "Lower back", abs: "Abs", obliques: "Obliques",
  quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", adductors: "Adductors", calves: "Calves", shins: "Shins", hipFlexors: "Hip flexors",
};

export const HYROX_STATIONS = ["SkiErg 1000 m", "Sled Push 50 m", "Sled Pull 50 m", "Burpee Broad Jumps 80 m", "Rowing 1000 m", "Farmers Carry 200 m", "Sandbag Lunges 100 m", "Wall Balls 100", "Run 1 km"];
