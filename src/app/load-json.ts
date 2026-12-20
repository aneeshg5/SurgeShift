export async function loadJson<T>(name: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`)
  if (!response.ok) throw new Error(`The ${name} data did not load (error ${response.status})`)
  return response.json() as Promise<T>
}
