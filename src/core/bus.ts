export class Bus<M extends object> {
  private map = new Map<keyof M, ((p: never) => void)[]>();
  on<K extends keyof M>(type: K, fn: (p: M[K]) => void): () => void {
    const list = this.map.get(type) ?? [];
    list.push(fn as (p: never) => void);
    this.map.set(type, list);
    return () => { const i = list.indexOf(fn as (p: never) => void); if (i >= 0) list.splice(i, 1); };
  }
  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const list = this.map.get(type);
    if (list) for (let i = 0; i < list.length; i++) (list[i] as (p: M[K]) => void)(payload);
  }
}
