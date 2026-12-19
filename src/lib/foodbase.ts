// Small built-in food table used when there is no API key (and as quick-add suggestions).
// Values per stated unit. g = grams in that unit (for "150 g chicken" style input).
export interface BaseFood { names: string[]; unit: string; g?: number; kcal: number; p: number; c: number; f: number }

const F = (names: string, unit: string, kcal: number, p: number, c: number, f: number, g?: number): BaseFood => ({ names: names.split("|"), unit, kcal, p, c, f, g });

export const FOODBASE: BaseFood[] = [
  F("egg|eggs|whole egg", "1 egg", 72, 6.3, 0.4, 4.8, 50),
  F("egg white|egg whites", "1 egg white", 17, 3.6, 0.2, 0.1, 33),
  F("sourdough toast|sourdough|sourdough bread", "1 slice", 120, 4.5, 23, 0.8, 50),
  F("toast|bread|slice of bread", "1 slice", 80, 3, 14, 1, 30),
  F("baguette|tradition", "1/4 baguette", 180, 6, 36, 1, 65),
  F("croissant", "1 croissant", 230, 4.5, 26, 12, 55),
  F("pain au chocolat", "1 piece", 270, 5, 30, 14, 65),
  F("oats|porridge|oatmeal|flocons d'avoine", "40 g", 150, 5.3, 25, 2.8, 40),
  F("banana|bananas", "1 banana", 105, 1.3, 27, 0.4, 118),
  F("apple|apples", "1 apple", 95, 0.5, 25, 0.3, 180),
  F("orange", "1 orange", 62, 1.2, 15, 0.2, 130),
  F("blueberries|berries", "100 g", 57, 0.7, 14, 0.3, 100),
  F("dates|date", "1 date", 66, 0.4, 18, 0, 24),
  F("chicken breast|chicken|poulet", "100 g", 165, 31, 0, 3.6, 100),
  F("turkey|dinde", "100 g", 135, 29, 0, 1.5, 100),
  F("beef mince 5%|lean beef|steak haché 5%", "100 g", 137, 21, 0, 5, 100),
  F("beef mince|steak haché|ground beef", "100 g", 215, 19, 0, 15, 100),
  F("salmon|saumon", "100 g", 208, 20, 0, 13, 100),
  F("tuna|thon", "1 can (drained 112 g)", 130, 29, 0, 1, 112),
  F("white fish|cod|cabillaud", "100 g", 82, 18, 0, 0.7, 100),
  F("shrimp|prawns|crevettes", "100 g", 99, 24, 0.2, 0.3, 100),
  F("tofu", "100 g", 144, 15, 3, 9, 100),
  F("rice|white rice|riz", "100 g cooked", 130, 2.7, 28, 0.3, 100),
  F("basmati rice", "100 g cooked", 121, 3.5, 25, 0.4, 100),
  F("pasta|pâtes|spaghetti", "100 g cooked", 158, 5.8, 31, 0.9, 100),
  F("potato|potatoes|pomme de terre", "100 g", 77, 2, 17, 0.1, 100),
  F("sweet potato", "100 g", 86, 1.6, 20, 0.1, 100),
  F("wrap|tortilla", "1 wrap", 190, 5, 32, 4.5, 62),
  F("bagel", "1 bagel", 250, 10, 48, 1.5, 95),
  F("greek yogurt|skyr|yaourt grec 0%|fromage blanc 0%", "150 g", 90, 15, 6, 0.3, 150),
  F("yogurt|yaourt", "125 g", 75, 4.5, 6, 3.5, 125),
  F("milk|lait", "250 ml", 115, 8.5, 12, 3.8, 250),
  F("skimmed milk|lait écrémé", "250 ml", 85, 8.5, 12, 0.3, 250),
  F("whey|protein shake|whey shake|scoop of whey", "1 scoop (30 g)", 120, 24, 3, 1.5, 30),
  F("casein", "1 scoop (30 g)", 115, 24, 3, 1, 30),
  F("cottage cheese", "100 g", 98, 11, 3.4, 4.3, 100),
  F("cheese|emmental|comté", "30 g", 120, 8.5, 0, 9.5, 30),
  F("mozzarella", "60 g", 150, 11, 1, 11, 60),
  F("butter|beurre", "10 g", 72, 0.1, 0, 8.1, 10),
  F("olive oil|oil|huile", "1 tbsp", 119, 0, 0, 13.5, 13.5),
  F("peanut butter|beurre de cacahuète", "1 tbsp (16 g)", 95, 3.5, 3.5, 8, 16),
  F("almonds|amandes", "30 g", 174, 6.3, 6.5, 15, 30),
  F("avocado|avocat", "1/2 avocado", 120, 1.5, 6, 11, 75),
  F("honey|miel", "1 tbsp", 64, 0.1, 17, 0, 21),
  F("jam|confiture", "1 tbsp", 50, 0.1, 13, 0, 20),
  F("broccoli|brocoli", "100 g", 34, 2.8, 7, 0.4, 100),
  F("salad|lettuce|salade", "1 bowl", 20, 1.5, 3, 0.2, 100),
  F("vegetables|veg|légumes", "150 g", 50, 2.5, 9, 0.5, 150),
  F("tomato|tomatoes", "1 tomato", 22, 1.1, 4.8, 0.2, 120),
  F("lentils|lentilles", "100 g cooked", 116, 9, 20, 0.4, 100),
  F("chickpeas|pois chiches", "100 g cooked", 164, 8.9, 27, 2.6, 100),
  F("hummus|houmous", "2 tbsp", 70, 2, 4, 5, 30),
  F("kebab|döner", "1 kebab sandwich", 750, 38, 65, 36),
  F("pizza", "1 slice", 285, 12, 36, 10, 107),
  F("tarte flambée|flammekueche", "1/2 tarte", 450, 15, 45, 23),
  F("burger", "1 burger", 550, 28, 45, 28),
  F("fries|frites", "1 portion", 365, 4, 48, 17, 117),
  F("energy gel|gel", "1 gel", 90, 0, 22, 0),
  F("sports drink|isotonic", "500 ml", 120, 0, 30, 0),
  F("rice cake|rice cakes|galette de riz", "1 cake", 35, 0.7, 7.3, 0.3, 9),
  F("granola", "50 g", 225, 5, 32, 8.5, 50),
  F("protein bar", "1 bar", 200, 20, 20, 7, 60),
  F("dark chocolate|chocolat noir", "20 g", 120, 1.6, 9, 8.5, 20),
  F("coffee|espresso|café", "1 cup", 2, 0.3, 0, 0),
  F("latte|cappuccino", "1 cup", 120, 6.5, 10, 6),
  F("orange juice|jus d'orange", "250 ml", 112, 1.7, 26, 0.5, 250),
  F("beer|bière", "330 ml", 145, 1.5, 12, 0),
  F("ham|jambon", "1 slice", 40, 6.5, 0.5, 1.3, 35),
  F("sushi", "1 piece", 45, 2, 8, 0.5),
];

const NUM_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, un: 1, une: 1, deux: 2, trois: 3 };

export interface ParsedItem { name: string; qty: number; serving: string; kcal: number; p: number; c: number; f: number; matched: boolean }

/** Offline parser: "2 eggs, 4 egg whites, sourdough toast, 150g chicken" */
export function parseFoodText(text: string): ParsedItem[] {
  return text
    .split(/,|\n|\+| and | et /i)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      let s = part.toLowerCase();
      let count = 1, grams: number | null = null;
      const gm = s.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml)\b/);
      if (gm) { grams = parseFloat(gm[1].replace(",", ".")); s = s.replace(gm[0], " "); }
      const nm = s.match(/^\s*(\d+(?:[.,]\d+)?|[a-z]+)\s+/);
      if (!gm && nm) {
        const n = parseFloat(nm[1].replace(",", "."));
        if (!isNaN(n)) { count = n; s = s.slice(nm[0].length); }
        else if (NUM_WORDS[nm[1]] != null) { count = NUM_WORDS[nm[1]]; s = s.slice(nm[0].length); }
      }
      s = s.replace(/\b(of|de|d'|slices?|tranches?|pieces?|portions?|x)\b/g, " ").replace(/\s+/g, " ").trim();
      let best: BaseFood | null = null, bestLen = 0;
      for (const f of FOODBASE) for (const n of f.names) {
        const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`);
        if (re.test(s) && n.length > bestLen) { best = f; bestLen = n.length; }
      }
      if (!best) return { name: part, qty: count, serving: "serving", kcal: 0, p: 0, c: 0, f: 0, matched: false };
      const mult = grams && best.g ? grams / best.g : count;
      const r = (v: number) => Math.round(v * mult * 10) / 10;
      return {
        name: best.names[0].replace(/^\w/, (c) => c.toUpperCase()),
        qty: grams ? 1 : count,
        serving: grams ? `${grams} g` : best.unit,
        kcal: Math.round(best.kcal * mult), p: r(best.p), c: r(best.c), f: r(best.f), matched: true,
      };
    });
}
