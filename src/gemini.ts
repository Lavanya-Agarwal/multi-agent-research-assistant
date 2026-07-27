import { GoogleGenAI, Type } from "@google/genai";
import { searchDuckDuckGo } from "./search.js";

const MODEL = "gemini-3.6-flash"; // Current Flash default checked in Google AI docs/model picker July 2026.

type CallOptions = {
  systemInstruction: string;
  userContent: string;
  tool?: "search_web";
  responseSchema?: object;
};

const searchTool = {
  functionDeclarations: [{
    name: "search_web",
    description: "Search the web for current, relevant sources on a research question.",
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING, description: "A concise web search query." } },
      required: ["query"],
    },
  }],
};

// Make every model role use one explicit, capped function-calling loop.
export async function callGemini(options: CallOptions): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing. Copy .env.example to .env and add a key.");

  const ai = new GoogleGenAI({ apiKey });
  const config = {
    systemInstruction: options.systemInstruction,
    ...(options.tool ? { tools: [searchTool] } : {}),
    ...(options.responseSchema
      ? { responseMimeType: "application/json", responseSchema: options.responseSchema }
      : {}),
  };
  const contents: object[] = [{ role: "user", parts: [{ text: options.userContent }] }];

  for (let round = 0; round < 3; round += 1) {
    const response = await ai.models.generateContent({ model: MODEL, contents, config });
    const calls = response.functionCalls ?? [];
    if (!options.tool || calls.length === 0) return response.text ?? "";

    // Preserve the model turn, then provide each requested search result to continue it.
    const modelContent = response.candidates?.[0]?.content;
    if (!modelContent) throw new Error("Gemini requested a tool but returned no model content");
    contents.push(modelContent);
    const parts = await Promise.all(calls.map(async (call) => {
      if (call.name !== "search_web" || typeof call.args?.query !== "string") {
        throw new Error("Gemini requested an invalid search_web call");
      }
      const result = await searchDuckDuckGo(call.args.query);
      return { functionResponse: { name: call.name, response: { result }, ...(call.id ? { id: call.id } : {}) } };
    }));
    contents.push({ role: "user", parts });
  }

  throw new Error("Gemini exceeded the 3-round tool-call safety limit");
}
