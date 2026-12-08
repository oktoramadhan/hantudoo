export type Status = 'open' | 'done' | 'canceled';

export interface Task {
  id: string;
  text: string;
  status: Status;
  folded: boolean;
  children: string[];
  parent: string | null;
  list: string;
}

export interface List {
  id: string;
  name: string;
  children: string[];
}

export interface Doc {
  lists: Record<string, List>;
  listOrder: string[];
  tasks: Record<string, Task>;
}

export type Filter = 'all' | 'open' | 'done' | 'canceled';

/** How far out you are: every list → one list's outline → the full list → one framed task. */
export type Level = 'every' | 'outline' | 'list' | 'frame';
