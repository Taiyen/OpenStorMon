import { COLORS } from "../interfaces/constants"

export const randomColor = (position: number) => position > COLORS.length - 1 ? COLORS[Math.floor(Math.random() * COLORS.length)] : COLORS[position]
