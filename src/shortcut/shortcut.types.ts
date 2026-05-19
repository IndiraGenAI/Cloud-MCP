export type StoryType = 'feature' | 'bug' | 'chore';

export interface ShortcutStory {
  id: number;
  name: string;
  description: string;
  story_type: StoryType;
  workflow_state_id: number;
  app_url: string;
  archived: boolean;
  completed: boolean;
  group_id?: string;
  workflow_id?: number;
  created_at: string;
  updated_at: string;
}

export interface ShortcutSearchResult {
  data: ShortcutStory[];
  next?: string | null;
  total?: number;
}

export interface WorkflowState {
  id: number;
  name: string;
  type: string;
}

export interface Workflow {
  id: number;
  name: string;
  states: WorkflowState[];
}

export interface CreateStoryInput {
  name: string;
  description?: string;
  story_type?: StoryType;
  workflow_state_id?: number;
  group_id?: string;
}

export interface UpdateStoryInput {
  name?: string;
  description?: string;
  workflow_state_id?: number;
  archived?: boolean;
}
