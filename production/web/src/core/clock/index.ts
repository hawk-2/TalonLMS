export interface Clock {
  now(): Date;
}
export const ROUND_HOURS = Object.freeze({ opens: 14, closes: 8 });
export const realClock: Clock = { now: () => new Date() };
/** A clock anchored to an injected clock; speed 0 pauses it. */
export class SettableClock implements Clock {
  private anchor: number;
  private sourceAnchor: number;
  private rate: number;
  constructor(
    initial: string | number | Date,
    private readonly source: Clock = realClock,
    speed = 0,
  ) {
    this.anchor = new Date(initial).getTime();
    this.sourceAnchor = source.now().getTime();
    this.rate = speed;
    if (!Number.isFinite(this.anchor) || !Number.isFinite(speed) || speed < 0)
      throw new RangeError("Invalid clock setting");
  }
  now(): Date {
    return new Date(this.anchor + (this.source.now().getTime() - this.sourceAnchor) * this.rate);
  }
  set(value: string | number | Date): void {
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) throw new RangeError("Invalid time");
    this.anchor = time;
    this.sourceAnchor = this.source.now().getTime();
  }
  move(milliseconds: number): void {
    if (!Number.isFinite(milliseconds)) throw new RangeError("Invalid duration");
    this.set(this.now().getTime() + milliseconds);
  }
  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed < 0) throw new RangeError("Invalid speed");
    this.set(this.now());
    this.rate = speed;
  }
}
