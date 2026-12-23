/* Positions in SDL2's function table. SDL only ever adds to the end of it. */
#define SLOT_LIMIT 2048
#ifdef _WIN32
#define SLOT_SDL_RenderCopy 306
#define SLOT_SDL_RenderPresent 309
#define SLOT_SDL_RenderFlush 655
#define SLOT_SDL_GetRendererOutputSize 268
#define SLOT_SDL_GL_GetProcAddress 514
#define SLOT_SDL_GL_GetCurrentContext 522
#else
#define SLOT_SDL_RenderCopy 302
#define SLOT_SDL_RenderPresent 305
#define SLOT_SDL_RenderFlush 650
#define SLOT_SDL_GetRendererOutputSize 264
#define SLOT_SDL_GL_GetProcAddress 510
#define SLOT_SDL_GL_GetCurrentContext 518
#endif
