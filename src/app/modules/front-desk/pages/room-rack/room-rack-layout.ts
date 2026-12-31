export type RoomRackDensity = 'comfortable' | 'compact';

export const ROOM_RACK_LAYOUT = {
  comfortable: { minCardWidth: 138, gap: 8, maxColumns: 10 },
  compact: { minCardWidth: 114, gap: 6, maxColumns: 15 }
} as const;

export function targetRoomColumns(totalRooms: number, density: RoomRackDensity): number {
  if (density === 'comfortable' || !Number.isFinite(totalRooms)) return 10;
  if (totalRooms <= 30) return 10;
  if (totalRooms <= 60) return 12;
  if (totalRooms <= 100) return 14;
  return 15;
}

export function roomColumnsForWidth(totalRooms: number, density: RoomRackDensity, availableWidth: number): number {
  const { minCardWidth, gap } = ROOM_RACK_LAYOUT[density];
  const width = Number.isFinite(availableWidth) ? Math.max(0, availableWidth) : 0;
  const fittingColumns = Math.floor((width + gap) / (minCardWidth + gap));
  return Math.max(1, Math.min(targetRoomColumns(totalRooms, density), fittingColumns));
}
