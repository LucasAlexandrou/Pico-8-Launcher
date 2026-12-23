/* p8fx: draws a shader and a bezel inside an SDL2 program's own window.
 *
 * SDL2 loads the library named in SDL_DYNAMIC_API and asks it to fill in SDL's
 * function table. This one fills the table from a normal SDL2, then replaces
 * SDL_RenderCopy (to learn where the game is drawn) and SDL_RenderPresent (to
 * draw on top just before the frame is shown). No program file is changed.
 *
 * Environment:
 *   SDL_DYNAMIC_API    path of this library
 *   SDL_RENDER_DRIVER  must be "opengl"
 *   P8FX_SHADER        GLSL fragment shader (GLSL ES 1.00 style), optional
 *   P8FX_OVERLAY       bezel image, a PNG with a clear opening, optional
 *   P8FX_DESIGN        window size that -draw_rect was worked out for, such as
 *                      1920x1080. The picture is scaled if the real size differs.
 *   P8FX_SDL           SDL2 to use when the program's own cannot be found
 *   P8FX_LOG           log file, optional
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#ifdef _WIN32
#include <windows.h>
#define EXPORT __declspec(dllexport)
#define CALL __cdecl
#else
#include <dlfcn.h>
#include <time.h>
#define EXPORT __attribute__((visibility("default")))
#define CALL
#define APIENTRY
#endif
#include <GL/gl.h>
#include <GL/glext.h>
#include "sdl_slots.h"

#define STB_IMAGE_IMPLEMENTATION
#define STB_IMAGE_STATIC
#define STBI_ONLY_PNG
#define STBI_NO_STDIO
#define STBI_NO_FAILURE_STRINGS
#include "stb_image.h"

typedef struct { int x, y, w, h; } Rect;
typedef int32_t (CALL *EntryFn)(uint32_t, void *, uint32_t);
typedef int (CALL *RenderCopyFn)(void *, void *, const Rect *, const Rect *);
typedef void (CALL *RenderPresentFn)(void *);
typedef int (CALL *RenderFlushFn)(void *);
typedef int (CALL *OutputSizeFn)(void *, int *, int *);
typedef void *(CALL *GetProcFn)(const char *);
typedef void *(CALL *CurrentContextFn)(void);

static void *real[SLOT_LIMIT];
static RenderCopyFn real_copy;
static RenderPresentFn real_present;
static Rect game;
static int have_game;
static FILE *logfile;

#define GLFUNCS(X) \
  X(PFNGLCREATESHADERPROC, CreateShader) X(PFNGLSHADERSOURCEPROC, ShaderSource) \
  X(PFNGLCOMPILESHADERPROC, CompileShader) X(PFNGLGETSHADERIVPROC, GetShaderiv) \
  X(PFNGLGETSHADERINFOLOGPROC, GetShaderInfoLog) X(PFNGLCREATEPROGRAMPROC, CreateProgram) \
  X(PFNGLATTACHSHADERPROC, AttachShader) X(PFNGLLINKPROGRAMPROC, LinkProgram) \
  X(PFNGLGETPROGRAMIVPROC, GetProgramiv) X(PFNGLUSEPROGRAMPROC, UseProgram) \
  X(PFNGLGETUNIFORMLOCATIONPROC, GetUniformLocation) X(PFNGLUNIFORM1IPROC, Uniform1i) \
  X(PFNGLUNIFORM1FPROC, Uniform1f) X(PFNGLUNIFORM2FPROC, Uniform2f) \
  X(PFNGLACTIVETEXTUREPROC, ActiveTexture)
#define DECLARE(type, name) static type p##name;
GLFUNCS(DECLARE)

static void say(const char *fmt, const char *arg) {
  if (!logfile) return;
  fprintf(logfile, fmt, arg);
  fputc('\n', logfile);
  fflush(logfile);
}

static double now_ms(void) {
#ifdef _WIN32
  LARGE_INTEGER t, f;
  QueryPerformanceCounter(&t);
  QueryPerformanceFrequency(&f);
  return t.QuadPart * 1000.0 / f.QuadPart;
#else
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1000.0 + t.tv_nsec / 1e6;
#endif
}

static char *read_file(const char *path, size_t *size) {
  FILE *f = path && *path ? fopen(path, "rb") : NULL;
  long n;
  char *data;
  if (!f) return NULL;
  fseek(f, 0, SEEK_END);
  n = ftell(f);
  rewind(f);
  data = n >= 0 ? malloc((size_t)n + 1) : NULL;
  if (data && fread(data, 1, (size_t)n, f) != (size_t)n) { free(data); data = NULL; }
  fclose(f);
  if (!data) return NULL;
  data[n] = 0;
  if (size) *size = (size_t)n;
  return data;
}

static GLuint compile(GLenum type, const char *source) {
  GLuint shader = pCreateShader(type);
  GLint ok = 0;
  char message[1024] = "";
  pShaderSource(shader, 1, &source, NULL);
  pCompileShader(shader);
  pGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
  if (ok) return shader;
  pGetShaderInfoLog(shader, sizeof message, NULL, message);
  say("shader error: %s", message);
  return 0;
}

static void *context;
static int usable;
static GLuint program, game_texture, overlay_texture;
static double started;

static GLuint new_texture(GLint filter) {
  GLuint id;
  glGenTextures(1, &id);
  glBindTexture(GL_TEXTURE_2D, id);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  return id;
}

/* Runs again whenever the GL context changes, such as after a renderer reset. */
static void setup(void) {
  static const char vertex[] =
      "varying vec2 vUV;\n"
      "void main() { vUV = gl_MultiTexCoord0.xy; gl_Position = gl_Vertex; }\n";
  GetProcFn get = (GetProcFn)real[SLOT_SDL_GL_GetProcAddress];
  char *source, *image;
  size_t size = 0;
  usable = 1;
  program = overlay_texture = 0;
  started = now_ms();
#define LOAD(type, name) p##name = (type)get("gl" #name); if (!p##name) usable = 0;
  GLFUNCS(LOAD)
  if (!usable) { say("%s", "OpenGL 2.0 is not available"); return; }
  say("GL renderer: %s", (const char *)glGetString(GL_RENDERER));
  game_texture = new_texture(GL_NEAREST);

  source = read_file(getenv("P8FX_SHADER"), NULL);
  if (source) {
    GLuint v = compile(GL_VERTEX_SHADER, vertex), f = compile(GL_FRAGMENT_SHADER, source);
    GLint ok = 0;
    if (v && f) {
      program = pCreateProgram();
      pAttachShader(program, v);
      pAttachShader(program, f);
      pLinkProgram(program);
      pGetProgramiv(program, GL_LINK_STATUS, &ok);
      if (!ok) program = 0;
    }
    say("shader: %s", program ? "ready" : "failed, showing the plain game");
    free(source);
  }

  image = read_file(getenv("P8FX_OVERLAY"), &size);
  if (image) {
    int w = 0, h = 0;
    unsigned char *pixels = size < 0x7fffffff ? stbi_load_from_memory((unsigned char *)image, (int)size, &w, &h, NULL, 4) : NULL;
    if (pixels) {
      /* Blend with colour already multiplied by alpha, so scaled edges stay clean. */
      size_t i, n = (size_t)w * h;
      for (i = 0; i < n; i++) {
        unsigned char *p = pixels + i * 4;
        p[0] = p[0] * p[3] / 255;
        p[1] = p[1] * p[3] / 255;
        p[2] = p[2] * p[3] / 255;
      }
      overlay_texture = new_texture(GL_LINEAR);
      glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
      glTexParameteri(GL_TEXTURE_2D, GL_GENERATE_MIPMAP, GL_TRUE);
      glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
      glPixelStorei(GL_UNPACK_ROW_LENGTH, 0);
      glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
      stbi_image_free(pixels);
    }
    say("overlay: %s", overlay_texture ? "ready" : "bad file");
    free(image);
  }
}

static void quad(float x0, float y0, float x1, float y1, float top, float bottom) {
  glBegin(GL_TRIANGLE_STRIP);
  glTexCoord2f(0, top); glVertex2f(x0, y1);
  glTexCoord2f(1, top); glVertex2f(x1, y1);
  glTexCoord2f(0, bottom); glVertex2f(x0, y0);
  glTexCoord2f(1, bottom); glVertex2f(x1, y0);
  glEnd();
}

static void draw(int w, int h) {
  GLint old_program = 0, old_unit = 0;
  int bottom = h - game.y - game.h;
  float x0 = game.x * 2.0f / w - 1, x1 = (game.x + game.w) * 2.0f / w - 1;
  float y0 = bottom * 2.0f / h - 1, y1 = (bottom + game.h) * 2.0f / h - 1;

  glGetIntegerv(GL_CURRENT_PROGRAM, &old_program);
  glGetIntegerv(GL_ACTIVE_TEXTURE, &old_unit);
  pActiveTexture(GL_TEXTURE0);
  glPushAttrib(GL_ALL_ATTRIB_BITS);
  glPushClientAttrib(GL_CLIENT_ALL_ATTRIB_BITS);
  glMatrixMode(GL_PROJECTION); glPushMatrix(); glLoadIdentity();
  glMatrixMode(GL_MODELVIEW); glPushMatrix(); glLoadIdentity();
  glDisable(GL_SCISSOR_TEST);
  glDisable(GL_BLEND);
  glDisable(GL_DEPTH_TEST);
  glDisable(GL_CULL_FACE);
  glEnable(GL_TEXTURE_2D);
  glColor4f(1, 1, 1, 1);
  glViewport(0, 0, w, h);

  if (program) {
    glBindTexture(GL_TEXTURE_2D, game_texture);
    glCopyTexImage2D(GL_TEXTURE_2D, 0, GL_RGB, game.x, bottom, game.w, game.h, 0);
    pUseProgram(program);
    pUniform1i(pGetUniformLocation(program, "uTex"), 0);
    pUniform2f(pGetUniformLocation(program, "uSource"), 128, 128);
    pUniform2f(pGetUniformLocation(program, "uOutput"), (float)game.w, (float)game.h);
    pUniform1f(pGetUniformLocation(program, "uTime"), (float)((now_ms() - started) / 1000));
    quad(x0, y0, x1, y1, 1, 0);
  }
  pUseProgram(0);
  if (overlay_texture) {
    glEnable(GL_BLEND);
    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
    glBindTexture(GL_TEXTURE_2D, overlay_texture);
    glTexEnvi(GL_TEXTURE_ENV, GL_TEXTURE_ENV_MODE, GL_MODULATE);
    quad(-1, -1, 1, 1, 0, 1);
  }

  glMatrixMode(GL_PROJECTION); glPopMatrix();
  glMatrixMode(GL_MODELVIEW); glPopMatrix();
  glPopClientAttrib();
  glPopAttrib();
  pActiveTexture(old_unit);
  pUseProgram(old_program);
}

/* -draw_rect is in pixels for one window size. Alt+Enter and display scaling
 * change the real size, so scale the picture to stay inside the stretched bezel.
 * PICO-8 still maps the mouse with the old rectangle while this is active. */
static int CALL hook_copy(void *renderer, void *texture, const Rect *from, const Rect *to) {
  static int first_w, first_h;
  int w = 0, h = 0;
  if (!to || to->w <= 0 || to->h <= 0) return real_copy(renderer, texture, from, to);
  ((OutputSizeFn)real[SLOT_SDL_GetRendererOutputSize])(renderer, &w, &h);
  if (w <= 0 || h <= 0) return real_copy(renderer, texture, from, to);
  if (!first_w) {
    const char *design = getenv("P8FX_DESIGN");
    if (!design || sscanf(design, "%dx%d", &first_w, &first_h) != 2 || first_w <= 0 || first_h <= 0) {
      first_w = w;
      first_h = h;
    }
  }
  game = *to;
  have_game = 1;
  if (w != first_w || h != first_h) {
    game.x = to->x * w / first_w;
    game.w = to->w * w / first_w;
    game.y = to->y * h / first_h;
    game.h = to->h * h / first_h;
  }
  return real_copy(renderer, texture, from, &game);
}

static void CALL hook_present(void *renderer) {
  static double spent, last_report;
  static int frames;
  void *current = ((CurrentContextFn)real[SLOT_SDL_GL_GetCurrentContext])();
  int w = 0, h = 0;
  double start = now_ms();
  if (!current) {
    static int said;
    if (!said++) say("%s", "not an OpenGL renderer, showing the plain game");
  } else {
    if (real[SLOT_SDL_RenderFlush]) ((RenderFlushFn)real[SLOT_SDL_RenderFlush])(renderer);
    if (current != context) { context = current; setup(); }
    ((OutputSizeFn)real[SLOT_SDL_GetRendererOutputSize])(renderer, &w, &h);
    if (usable && have_game && w > 0 && h > 0) {
      draw(w, h);
      if (getenv("P8FX_FINISH")) glFinish();
    }
  }
  spent += now_ms() - start;
  frames++;
  if (logfile && start - last_report > 2000) {
    fprintf(logfile, "window %dx%d game %d,%d %dx%d frames %d avg added %.3f ms per frame\n",
            w, h, game.x, game.y, game.w, game.h, frames, spent / frames);
    fflush(logfile);
    last_report = start;
    spent = 0;
    frames = 0;
  }
  real_present(renderer);
}

EXPORT int32_t CALL SDL_DYNAPI_entry(uint32_t version, void *table, uint32_t size);

static EntryFn find_sdl(void) {
  const char *fallback = getenv("P8FX_SDL");
#ifdef _WIN32
  HMODULE lib = GetModuleHandleA("SDL2.dll");
  if (!lib && fallback) lib = LoadLibraryA(fallback);
  return lib ? (EntryFn)(void *)GetProcAddress(lib, "SDL_DYNAPI_entry") : NULL;
#else
  /* A program with SDL built in does not usually export this, so use another SDL2. */
  void *found = dlsym(RTLD_DEFAULT, "SDL_DYNAPI_entry");
  void *lib;
  if (found == (void *)SDL_DYNAPI_entry) found = NULL; /* the search can return this library */
  lib = found ? NULL : dlopen(fallback && *fallback ? fallback : "libSDL2-2.0.so.0", RTLD_NOW | RTLD_LOCAL);
  if (lib) found = dlsym(lib, "SDL_DYNAPI_entry");
  return (EntryFn)found;
#endif
}

EXPORT int32_t CALL SDL_DYNAPI_entry(uint32_t version, void *table, uint32_t size) {
  const char *path = getenv("P8FX_LOG");
  EntryFn entry = find_sdl();
  void **slots = table;
  int32_t result;
  uint32_t n;
  if (path && !logfile) logfile = fopen(path, "w");
  if (!entry) { say("%s", "no SDL2 found"); return -1; }
  result = entry(version, table, size);
  if (result < 0) { say("%s", "this SDL2 is older than the program needs"); return result; }
  /* SDL refuses a table bigger than its own, so find the biggest it accepts. */
  for (n = SLOT_LIMIT; n > size / sizeof(void *); n--)
    if (entry(version, real, n * sizeof(void *)) >= 0) break;
  if (n <= size / sizeof(void *)) memcpy(real, table, size < sizeof real ? size : sizeof real);
  real_copy = (RenderCopyFn)real[SLOT_SDL_RenderCopy];
  real_present = (RenderPresentFn)real[SLOT_SDL_RenderPresent];
  slots[SLOT_SDL_RenderCopy] = (void *)hook_copy;
  slots[SLOT_SDL_RenderPresent] = (void *)hook_present;
  say("%s", "hooked");
  return result;
}
