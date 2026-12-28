import { z } from "zod"

// Request parts that customer checkout and admin drafts both accept.

export const cartItemsSchema = z
  .array(z.object({ productId: z.number().int(), quantity: z.number().int().min(0).max(999) }))
  .max(200)

export const addressSchema = z.object({
  line1: z.string().trim().min(1, "Enter a street address").max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, "Enter a city").max(100),
  state: z.string().trim().min(2, "Enter a state").max(50),
  postalCode: z.string().trim().min(3, "Enter a ZIP code").max(20),
})
