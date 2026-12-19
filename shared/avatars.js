// Arcades on Acid cast — copied from our own Perp Boy art (originals untouched).
export const AVATARS = [
  { id: "old_bo", name: "Old Bo By-then", img: "/avatars/old_bo.png", tag: "Your caller, sonny!" },
  { id: "karen", name: "Karen", img: "/avatars/karen.png", tag: "I want the manager!" },
  { id: "tinfoil", name: "Tinfoil Guy", img: "/avatars/tinfoil.png", tag: "The balls are rigged!" },
  { id: "kim", name: "Kim", img: "/avatars/kim.png", tag: "Supreme dabber" },
  { id: "gav", name: "Plasterer Gav", img: "/avatars/gav.png", tag: "Smooth as a skim coat" },
  { id: "itch", name: "Itch", img: "/avatars/itch.png", tag: "Woof! Good girl" },
  { id: "perp_boy", name: "Perp Boy", img: "/avatars/perp_boy.png", tag: "On yer bike!" },
  { id: "alice", name: "Alice", img: "/avatars/alice.png", tag: "Eyes down, kettle on!" },
  { id: "tiggy_kid", name: "Tiggy Kid", img: "/avatars/tiggy_kid.png", tag: "Tag, you're it!" },
];
export const avatarById = id => AVATARS.find(a => a.id === id) || AVATARS[0];
