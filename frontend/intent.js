import { classifyEquipment, normalize } from "./equipment-params.js";
import { classifyKnowledge } from "./knowledge-demo.js";

export function routeIntent(input) {
  const text = normalize(input);
  if (!text) return { error: "CLARIFICATION_REQUIRED" };
  const equipment = classifyEquipment(text);
  if (equipment) return equipment;
  const knowledge = classifyKnowledge(text);
  if (knowledge !== "scope") return { type: "knowledge", knowledge };
  return { error: "OUT_OF_SCOPE" };
}
