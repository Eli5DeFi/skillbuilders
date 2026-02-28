#!/usr/bin/env node
import { program } from "commander";
import { analyzeCommand } from "./commands/analyze.js";
import { publishCommand } from "./commands/publish.js";
import { loginCommand } from "./commands/login.js";

program
  .name("skillbuilders")
  .description("Build AI agent skills from your git repository")
  .version("0.1.0");

program.addCommand(analyzeCommand);
program.addCommand(publishCommand);
program.addCommand(loginCommand);

program.parse(process.argv);
