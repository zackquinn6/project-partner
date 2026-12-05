import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { getRequiredSecret, verifyAdmin } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const requestSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(4000).nullable().optional(),
  proposed_entity: z.string().max(40).nullable().optional(),
});

const responseSchema = z.object({
  entity: z.enum(["tool", "material"]),
  category: z.string().min(1).max(40),
  specialty_scale: z.union([z.literal(1), z.literal(2), z.literal(3), z.null()]),
});

const TOOL_CATEGORIES = ["PPE", "Hand Tool", "Power Tool", "Other"] as const;
const MATERIAL_CATEGORIES = ["Consumables", "PPE", "Components"] as const;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    await verifyAdmin(req);
    const body = requestSchema.parse(await req.json());
    const OPENAI_API_KEY = getRequiredSecret("OPENAI_API_KEY");

    const system = `You classify catalog items for Project Partner's shared tool/material vocabulary.
Return JSON only: {"entity":"tool"|"material","category":string,"specialty_scale":1|2|3|null}

entity:
- tool = reusable equipment kept and reused
- material = bought for the job and installed or used up

If entity is tool, category must be one of: ${TOOL_CATEGORIES.join(", ")}
specialty_scale for tools:
- 1 Common: already in most homes or needed on almost every job
- 2 Typical: standard for a project type, often rented
- 3 Specialized: trade-specific or rarely owned
specialty_scale must be null for materials.

If entity is material, category must be one of: ${MATERIAL_CATEGORIES.join(", ")}
- Consumables: used up (tape, adhesive, sandpaper, bags of fasteners)
- Components: lasting parts that stay in the finished work (outlet, wax ring, transition strip)
- PPE: safety gear worn while working`;

    const user = JSON.stringify({
      name: body.name,
      description: body.description ?? null,
      proposed_entity: body.proposed_entity ?? null,
    });

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("OpenAI classify-vocab-proposal", response.status, errText);
      return new Response(JSON.stringify({ error: "Classification model failed" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content || typeof content !== "string") {
      return new Response(JSON.stringify({ error: "Empty classification response" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = responseSchema.parse(JSON.parse(content));
    if (parsed.entity === "tool") {
      if (!(TOOL_CATEGORIES as readonly string[]).includes(parsed.category) || parsed.specialty_scale == null) {
        return new Response(JSON.stringify({ error: "Invalid tool classification" }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else if (
      !(MATERIAL_CATEGORIES as readonly string[]).includes(parsed.category) ||
      parsed.specialty_scale != null
    ) {
      return new Response(JSON.stringify({ error: "Invalid material classification" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        entity: parsed.entity,
        category: parsed.category,
        specialty_scale: parsed.specialty_scale,
        source: "ai",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status =
      message.includes("Admin access") || message.includes("authorization") || message.includes("expired")
        ? 401
        : message.includes("OPENAI_API_KEY")
          ? 500
          : 400;
    console.error("classify-vocab-proposal", message);
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
