const { z } = require("zod");

const { SERVICES } = require("../services/ai/details");

// What the customer tapped instead of typing. The server records these itself, so they do
// not depend on a model reading the message correctly.
const picks = z
  .object({
    eventType: z.enum(["wedding", "engagement", "graduation", "birthday"]),
    city: z.string().trim().min(1).max(40),
    guests: z.number().int().min(1).max(20000),
    budget: z.number().int().min(1).max(10000000),
    services: z.array(z.enum(SERVICES)).min(1).max(SERVICES.length),
  })
  .partial()
  .strict();

// Only the new message is sent: the server keeps the conversation
const chatSchema = {
  body: z.object({
    message: z.string().trim().min(1, "Message cannot be empty").max(4000, "Message is too long"),
    language: z.enum(["ar", "en"]).default("ar"),
    picks: picks.optional(),
  }),
};

const bookedSchema = {
  body: z.object({ bookingId: z.string().min(1).max(64), language: z.enum(["ar", "en"]).default("ar") }),
};

module.exports = { chatSchema, bookedSchema };
