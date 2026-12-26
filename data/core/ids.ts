// Whether a value sent to the server is an id, asked before it goes into a query.

import { z } from "zod";

export const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
