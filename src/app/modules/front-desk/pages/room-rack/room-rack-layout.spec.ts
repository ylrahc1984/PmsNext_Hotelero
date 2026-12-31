import { roomColumnsForWidth, targetRoomColumns } from './room-rack-layout';

describe('Room Rack adaptive columns', () => {
  it('uses full hotel capacity thresholds for compact view', () => {
    const expectations: [number, number][] = [
      [1, 10], [20, 10], [30, 10], [31, 12], [60, 12],
      [61, 14], [100, 14], [101, 15], [163, 15]
    ];
    for (const [rooms, expected] of expectations) {
      expect(targetRoomColumns(rooms, 'compact')).withContext(`${rooms} rooms`).toBe(expected);
      expect(targetRoomColumns(rooms, 'comfortable')).toBe(10);
    }
    expect(targetRoomColumns(Number.NaN, 'compact')).toBe(10);
    expect(targetRoomColumns(0, 'compact')).toBe(10);
  });

  it('fits columns to container width without exceeding the density limit', () => {
    expect(roomColumnsForWidth(163, 'compact', 1794)).toBe(15);
    expect(roomColumnsForWidth(163, 'compact', 800)).toBe(6);
    expect(roomColumnsForWidth(163, 'comfortable', 1794)).toBe(10);
    expect(roomColumnsForWidth(163, 'compact', 0)).toBe(1);
    expect(roomColumnsForWidth(163, 'compact', -100)).toBe(1);
    expect(roomColumnsForWidth(163, 'compact', Number.NaN)).toBe(1);
  });
});
