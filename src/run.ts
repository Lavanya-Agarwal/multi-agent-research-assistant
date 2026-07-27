import "dotenv/config";
import { callGemini } from "./gemini.js";

type Plan = { subQuestions: string[] };

// Parse the coordinator's contract defensively; a single question is a safe fallback.
function plannedQuestions(text: string, original: string): string[] {
  try {
    const value = JSON.parse(text) as Plan;
    const questions = value.subQuestions?.filter((item) => typeof item === "string" && item.trim());
    return questions?.slice(0, 3) || [original];
  } catch {
    return [original];
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(" ").trim();
  if (!question) {
    console.error('Usage: npm start -- "Your research question"');
    process.exitCode = 1;
    return;
  }

  console.log("Planning research…");
  const planText = await callGemini({
    systemInstruction: "Break the research question into 2-3 independent, well-scoped sub-questions. Return only the requested JSON.",
    userContent: question,
    responseSchema: {
      type: "OBJECT",
      properties: { subQuestions: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["subQuestions"],
    },
  });
  const subQuestions = plannedQuestions(planText, question);

  // One good search already returns five sources; this avoids wasting the three-round safety budget.
  const researchSystem = "You're a focused web researcher. Call search_web exactly once for your one assigned sub-question. Then report 3-5 concise bullet points with source URLs from its results. Do not call search_web again. If the tool fails or turns up nothing useful, say so plainly.";
  const tasks = subQuestions.map(async (subQuestion) => {
    console.log(`→ Dispatched: ${subQuestion}`);
    try {
      const report = await callGemini({ systemInstruction: researchSystem, userContent: subQuestion, tool: "search_web" });
      console.log(`✓ Finished: ${subQuestion}`);
      return report;
    } catch (error) {
      // Print the cause now so a demo distinguishes DDG blocking from Gemini rate limits.
      console.log(`✗ Failed: ${subQuestion} — ${errorMessage(error)}`);
      throw error;
    }
  });
  const settled = await Promise.allSettled(tasks);
  const findings = settled.map((result, index) => result.status === "fulfilled"
    ? `Sub-question: ${subQuestions[index]}\n${result.value}`
    : `Could not research '${subQuestions[index]}': ${errorMessage(result.reason)}`);

  console.log("Synthesizing findings…\n");
  const answer = await callGemini({
    systemInstruction: "Synthesize these research findings into one coherent answer to the original question, citing sources inline, and explicitly note any sub-question that couldn't be researched rather than glossing over it.",
    userContent: `Original question: ${question}\n\nResearch findings:\n${findings.join("\n\n---\n\n")}`,
  });
  console.log(answer);
}

// Keep role-specific recovery in main while surfacing truly unhandled failures clearly.
main().catch((error) => {
  console.error(`Fatal error: ${errorMessage(error)}`);
  process.exitCode = 1;
});
