import { FieldPass } from "../pass.ts";
import { lens } from "./filter.ts";

export const live = () => new FieldPass(lens);
