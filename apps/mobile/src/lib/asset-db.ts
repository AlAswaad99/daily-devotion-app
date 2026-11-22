import { Asset } from 'expo-asset'
import { Directory, File, Paths } from 'expo-file-system'
import { log } from './log'

/**
 * Putting a bundled SQLite file where SQLite can open it, and keeping it current.
 *
 * A bundled asset is not a file SQLite can seek in, so it is copied out once. Copying only when
 * the file is missing was a trap: a new version of the app with a new version of the file (the
 * Bible with a search index added) found the old copy already there, trusted it, and opened a
 * database that did not have what the code expected — which looked like a search that never answers.
 *
 * So the copy is stamped with the asset's content hash, and copied again whenever the app brings a
 * different one. Where the hash is not known (a development build serving assets from Metro) the
 * sizes are compared instead. A copy that is empty or truncated is also copied again.
 */
export async function installDatabase(name: string, module: number): Promise<void> {
  const directory = new Directory(Paths.document, 'SQLite')
  if (!directory.exists) directory.create({ intermediates: true })

  const destination = new File(directory, name)
  const stamp = new File(directory, `${name}.stamp`)
  const asset = Asset.fromModule(module)

  const have = stamp.exists ? (await stamp.text()).trim() : null
  const present = destination.exists && (destination.size ?? 0) > 4096

  if (present && asset.hash && have === asset.hash) return

  await asset.downloadAsync()
  if (!asset.localUri) throw new Error(`the ${name} asset has no local file`)
  const source = new File(asset.localUri)

  // No hash to go by: the same size is as good a sign as there is that it is the same file.
  if (present && !asset.hash && have === `size:${source.size}` && destination.size === source.size) return

  log.info('db', `copying ${name} into place`, { replacing: present })
  if (destination.exists) destination.delete()
  source.copy(destination)
  stamp.write(asset.hash ?? `size:${source.size}`)
}
