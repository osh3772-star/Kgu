import { getDefaultConfig } from "expo/metro-config";

import { withoutZodLocales } from "./zod-without-locales.ts";

export default withoutZodLocales(getDefaultConfig(import.meta.dirname));
