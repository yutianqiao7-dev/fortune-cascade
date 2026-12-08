# ゲーム用の簡易サーバー (更新がすぐ反映されるようキャッシュを無効にする)
import http.server, sys, os

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a):
        pass

os.chdir(os.path.dirname(os.path.abspath(__file__)))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
http.server.ThreadingHTTPServer.allow_reuse_address = True
print(f'http://localhost:{port}/ で起動しました (閉じるとゲームも止まります)')
http.server.ThreadingHTTPServer(('', port), NoCache).serve_forever()
