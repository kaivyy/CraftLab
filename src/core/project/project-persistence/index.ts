import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ProjectActivityItem, ProjectRecord } from '@/types/project';
import type { EngineeringMaterial } from '@/types/material';
import type { LibraryComponent } from '@/types/component';
import type { CalculationHistoryEntry } from '@/types/engineering';
import type { RoundingRule } from '@/core/engineering/unit-system';

export type AppLanguage = 'en' | 'id';

export interface UserPreferences {
  language: AppLanguage;
  lengthDisplayUnit: 'mm' | 'cm' | 'm';
  massDisplayUnit: 'g' | 'kg';
  velocityDisplayUnit: 'm/s' | 'km/h';
  roundingRule: RoundingRule;
  precisionDigits: number;
  showGridByDefault: boolean;
  showAxesByDefault: boolean;
  showCenterlineByDefault: boolean;
  sidebarCollapsed: boolean;
  uiTextScale: 'compact' | 'comfortable' | 'large';
  uiTheme: 'dark' | 'soft_dark' | 'light';
  inspectorWidth: 'standard' | 'wide';
  inspectorCollapsed: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'en',
  lengthDisplayUnit: 'mm',
  massDisplayUnit: 'g',
  velocityDisplayUnit: 'm/s',
  roundingRule: 'significant_figures',
  precisionDigits: 4,
  showGridByDefault: true,
  showAxesByDefault: true,
  showCenterlineByDefault: true,
  sidebarCollapsed: false,
  uiTextScale: 'compact',
  uiTheme: 'soft_dark',
  inspectorWidth: 'standard',
  inspectorCollapsed: false,
};

const PREFS_STORAGE_KEY = 'craftlab_ui_preferences_v1';

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }
}

/**
 * Repository abstraction designed for future remote database backends
 * (e.g., PostgreSQL / Supabase / REST API) without altering core stores.
 */
export interface CraftlabRepository {
  listProjects(): Promise<ProjectRecord[]>;
  saveProject(project: ProjectRecord): Promise<void>;
  deleteProject(projectId: string): Promise<void>;
  listActivity(): Promise<ProjectActivityItem[]>;
  appendActivity(item: ProjectActivityItem): Promise<void>;
  listCustomMaterials(): Promise<EngineeringMaterial[]>;
  saveCustomMaterial(material: EngineeringMaterial): Promise<void>;
  deleteCustomMaterial(id: string): Promise<void>;
  listCustomComponents(): Promise<LibraryComponent[]>;
  saveCustomComponent(component: LibraryComponent): Promise<void>;
  deleteCustomComponent(id: string): Promise<void>;
  listCalcHistory(): Promise<CalculationHistoryEntry[]>;
  appendCalcHistory(entry: CalculationHistoryEntry): Promise<void>;
  clearAllData(): Promise<void>;
}

interface CraftlabDBSchema extends DBSchema {
  projects: { key: string; value: ProjectRecord };
  activity: { key: string; value: ProjectActivityItem };
  customMaterials: { key: string; value: EngineeringMaterial };
  customComponents: { key: string; value: LibraryComponent };
  calcHistory: { key: string; value: CalculationHistoryEntry };
}

const DB_NAME = 'craftlab_engineering_db';
const DB_VERSION = 1;

class IndexedDBCraftlabRepository implements CraftlabRepository {
  private dbPromise: Promise<IDBPDatabase<CraftlabDBSchema>> | null = null;

  private getDB(): Promise<IDBPDatabase<CraftlabDBSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<CraftlabDBSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('projects')) {
            db.createObjectStore('projects', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('activity')) {
            db.createObjectStore('activity', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('customMaterials')) {
            db.createObjectStore('customMaterials', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('customComponents')) {
            db.createObjectStore('customComponents', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('calcHistory')) {
            db.createObjectStore('calcHistory', { keyPath: 'id' });
          }
        },
      }).catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return this.dbPromise;
  }

  async listProjects(): Promise<ProjectRecord[]> {
    const db = await this.getDB();
    const list = await db.getAll('projects');
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveProject(project: ProjectRecord): Promise<void> {
    const db = await this.getDB();
    await db.put('projects', project);
  }

  async deleteProject(projectId: string): Promise<void> {
    const db = await this.getDB();
    await db.delete('projects', projectId);
  }

  async listActivity(): Promise<ProjectActivityItem[]> {
    const db = await this.getDB();
    const all = await db.getAll('activity');
    return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 30);
  }

  async appendActivity(item: ProjectActivityItem): Promise<void> {
    const db = await this.getDB();
    await db.put('activity', item);
  }

  async listCustomMaterials(): Promise<EngineeringMaterial[]> {
    const db = await this.getDB();
    return db.getAll('customMaterials');
  }

  async saveCustomMaterial(material: EngineeringMaterial): Promise<void> {
    const db = await this.getDB();
    await db.put('customMaterials', material);
  }

  async deleteCustomMaterial(id: string): Promise<void> {
    const db = await this.getDB();
    await db.delete('customMaterials', id);
  }

  async listCustomComponents(): Promise<LibraryComponent[]> {
    const db = await this.getDB();
    return db.getAll('customComponents');
  }

  async saveCustomComponent(component: LibraryComponent): Promise<void> {
    const db = await this.getDB();
    await db.put('customComponents', component);
  }

  async deleteCustomComponent(id: string): Promise<void> {
    const db = await this.getDB();
    await db.delete('customComponents', id);
  }

  async listCalcHistory(): Promise<CalculationHistoryEntry[]> {
    const db = await this.getDB();
    const all = await db.getAll('calcHistory');
    return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 50);
  }

  async appendCalcHistory(entry: CalculationHistoryEntry): Promise<void> {
    const db = await this.getDB();
    await db.put('calcHistory', entry);
  }

  async clearAllData(): Promise<void> {
    const db = await this.getDB();
    await Promise.all([
      db.clear('projects'),
      db.clear('activity'),
      db.clear('customMaterials'),
      db.clear('customComponents'),
      db.clear('calcHistory'),
    ]);
  }
}

export const craftlabRepository: CraftlabRepository = new IndexedDBCraftlabRepository();
