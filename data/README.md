# data

`storage/` holds user projects on disk. It is private runtime
data: gitignored, never part of the public repository, and it
must not be published or shared. The server creates it at
runtime (override the location with `MC_STORAGE`).
