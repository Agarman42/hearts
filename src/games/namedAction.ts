/** "You lead." for the player label, "Heather leads." for everyone else. */
export function namedAction(name: string, youForm: string, otherForm: string): string {
  const you = name.trim().toLowerCase() === 'you'
  return `${you ? 'You' : name} ${you ? youForm : otherForm}`
}
