import { z } from "zod";
import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { commitImport } from "@/lib/services/import";
import { readUpload } from "../upload";

const optionsSchema = z.object({
  createUnknownCategories: z.boolean().optional(),
  addAnywayRows: z.array(z.number().int()).max(2000).optional(),
});

export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const { fileName, rows, options } = await readUpload(req);
  return commitImport(access, fileName, rows, optionsSchema.parse(options));
});
