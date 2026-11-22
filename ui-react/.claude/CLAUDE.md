# CLAUDE.md

## Project
Xormon UI - Frontend web application for server/network monitoring with graphs, heatmaps, tables, dashboard, configuration

## Tech Stack
React, TypeScript, AntD, Plotly, Zustand

## Coding Standards
- TypeScript with strong types and generics
- Functional components
- 2 spaces indent
- Follow the ESLint rules in `eslint.config.js`: run `npx eslint <files>` on changed files and fix every error and warning in the code you touched
- JSX attributes use double quotes (`className="..."`), JavaScript strings single quotes

## Styles
- Avoid CSS `:has()`: it makes Chrome restyle the whole page on every DOM change (slow graph hover, resize).
  If unavoidable, keep it on the subject with a single simple argument, see `src/styles/_table.less`.

# LLM
- Read https://ant.design/llms-full.txt and understand Ant Design components. Use this knowledge when writing code with Ant Design.