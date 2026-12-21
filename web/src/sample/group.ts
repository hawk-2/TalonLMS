/** Sample members contain only their combined rating. */
export interface SampleGroupMember {
  name: string;
  rating: number;
}
export const SAMPLE_GROUP = Object.freeze({
  label: "Sample group",
  members: Object.freeze<readonly SampleGroupMember[]>([
    { name: "Avery", rating: 1375 },
    { name: "Jordan", rating: 1280 },
    { name: "Riley", rating: 1190 },
  ]),
});
