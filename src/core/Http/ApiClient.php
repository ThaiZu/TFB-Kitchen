<?php
namespace App\Kitchen\core\Http;


use App\Kitchen\core\Cookie\CookieManager;
use App\Kitchen\core\Support\UserHeaderProvider;
use CURLFile;

class ApiClient
{
    private $baseUrl;
    private $cookieManager;
    private $userHeaderProvider;

    public function __construct($baseUrl, CookieManager $cookieManager, UserHeaderProvider $userHeaderProvider)
    {
        $this->baseUrl = $baseUrl;
        $this->cookieManager = $cookieManager;
        $this->userHeaderProvider = $userHeaderProvider;
    }

    private function getHeaders() {
        $headers = [];
        $jwtToken = $this->cookieManager->getAccessToken();
        if ($jwtToken) {
            $headers[] = 'Authorization: Bearer ' . $jwtToken;
        }

        // The Kitchen server, not browser JavaScript, forwards the HttpOnly
        // signed shift context. API endpoints that attribute an irreversible
        // operation to an employee can therefore verify it independently.
        $shiftToken = $_COOKIE['kitchen_shift'] ?? '';
        if (is_string($shiftToken) && $shiftToken !== '') {
            $headers[] = 'X-Kitchen-Shift: ' . $shiftToken;
        }

        $language = $this->userHeaderProvider->getLanguage();

        if ($language) {
            $headers[] = 'Accept-Language: ' . $language;
        }

        return $headers;
    }

    private function initializeCurl($url) {
        $ch = curl_init($url);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);

        return $ch;
    }


    public function where($endpoint, $params, $decode_json = true) {
        $queryString = http_build_query($params);
        $endpoint = $endpoint . "?" . $queryString;

        return $this->get($endpoint, $decode_json);
    }

    public function get($endpoint, $decode_json = true) {
        $url = $this->baseUrl . $endpoint;

        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
        curl_setopt($ch, CURLOPT_HEADER, true); // Pobierz nagłówki

        $result = curl_exec($ch);

        $response_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);

        $header_size = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        $header = substr((string)$result, 0, $header_size);
        $body = substr((string)$result, $header_size);
        curl_close($ch);
        if(curl_errno($ch)) {
            error_log('Kitchen API unreachable: ' . curl_strerror(curl_errno($ch)));   // au journal, jamais dans la page
        }
        $response['data'] = [];
        $response['success'] = false;
        $response['error'] = [];
        $response['filename'] = '';

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
        {
            if($decode_json){
                $response['data'] = json_decode($body, true);
            } else {
                $response['data'] = $body;
            }
            $response['success'] = true;

            if (preg_match('/content-disposition:.*filename="([^"]+)"/i', $header, $matches)) {
                $response['filename'] = $matches[1];
            }


        } else {
            $response['error'] = $response_code;
        }

        return $response;
    }


    /**
     * Plusieurs GET JSON en parallèle, au plus $concurrency à la fois.
     *
     * Sert quand l'API ne donne une information qu'objet par objet (le détail
     * de chaque commande, par exemple) : les appels l'un après l'autre
     * additionneraient leurs temps de réponse, en parallèle ils se recouvrent.
     *
     * @param array<array-key,string> $endpoints
     * @return array<array-key,array{success:bool,data:mixed,error:mixed}> mêmes clés que $endpoints
     */
    public function getMany(array $endpoints, int $concurrency = 8): array
    {
        $results = [];
        $headers = $this->getHeaders();
        $queue = $endpoints;
        $multi = curl_multi_init();
        $running = [];

        $start = function () use (&$queue, &$running, $multi, $headers) {
            if (!$queue) {
                return;
            }
            $key = array_key_first($queue);
            $ch = $this->initializeCurl($this->baseUrl . $queue[$key]);
            unset($queue[$key]);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
            curl_setopt($ch, CURLOPT_TIMEOUT, 20);
            curl_multi_add_handle($multi, $ch);
            $running[(int)$ch] = [$key, $ch];
        };

        for ($i = 0; $i < max(1, $concurrency); $i++) {
            $start();
        }

        do {
            curl_multi_exec($multi, $active);
            if (curl_multi_select($multi, 1.0) === -1) {
                usleep(1000);
            }
            while ($done = curl_multi_info_read($multi)) {
                $ch = $done['handle'];
                [$key] = $running[(int)$ch];
                unset($running[(int)$ch]);
                $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
                $ok = $done['result'] === CURLE_OK && in_array($code, [200, 201, 204], true);
                $results[$key] = [
                    'success' => $ok,
                    'data'    => $ok ? json_decode((string)curl_multi_getcontent($ch), true) : [],
                    'error'   => $ok ? [] : $code,
                ];
                curl_multi_remove_handle($multi, $ch);
                curl_close($ch);
                $start();
            }
        } while ($running);

        curl_multi_close($multi);

        $ordered = [];
        foreach (array_keys($endpoints) as $key) {
            $ordered[$key] = $results[$key] ?? ['success' => false, 'data' => [], 'error' => 0];
        }
        return $ordered;
    }

    public function postToGetMultiplePDF($endpoint, $data) {
        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
        curl_setopt($ch, CURLOPT_HTTPHEADER, array_merge($headers, ['Content-Type: application/json']));
        curl_setopt($ch, CURLOPT_HEADER, true); // Pobierz nagłówki

        $result = curl_exec($ch);
        $response_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);

        $header_size = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        $header = substr((string)$result, 0, $header_size);
        $body = substr((string)$result, $header_size);

        curl_close($ch);

        $response['data'] = [];
        $response['success'] = false;
        $response['error'] = [];
        $response['filename'] = '';

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
        {
            $response['data'] = $body;
            $response['success'] = true;

            if (preg_match('/Content-Disposition:.*filename="([^"]+)"/', $header, $matches)) {
                $response['filename'] = $matches[1];
            }

        } else {
            $response['error'] = $response_code;
        }
        return $response;
    }


    public function login($endpoint, $data) {
        $ch = $this->initializeCurl($this->baseUrl . $endpoint);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($data),
            CURLOPT_HTTPHEADER => array_merge($this->getHeaders(), ['Content-Type: application/json']),
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 15,
        ]);
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $decoded = is_string($body) ? json_decode($body, true) : null;
        return array_merge(is_array($decoded) ? $decoded : [], ['auth_http_status' => $status]);
    }

    public function post($endpoint, $data) {
        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
        curl_setopt($ch, CURLOPT_HTTPHEADER, array_merge($headers, ['Content-Type: application/json']));

        $result = curl_exec($ch);
        $response_code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        // A few Kitchen writes (notably the atomic waste report) need the
        // conflict payload returned by the API.  Keep the legacy fields below
        // intact, but expose the decoded body to callers that need it.
        $decoded_data = is_string($result) ? json_decode($result, true) : null;
        $decoded_data = is_array($decoded_data) ? $decoded_data : [];
        $response['message'] = "";
        $response['inserted_id'] = -1;
        $response['success'] = false;
        $response['error'] = [];
        $response['code'] = $response_code;
        $response['data'] = $decoded_data;

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
        {
            $response['message'] = $decoded_data['message'] ?? null;
            $response['inserted_id'] = $decoded_data['inserted_id'] ?? null;
            $response['success'] = true;

        } else {
            $response['description'] = $decoded_data['description'] ?? null;
            $response['errors'] = is_array($decoded_data['errors'] ?? null) ? $decoded_data['errors'] : [];
        }


        return $response;
    }

    public function delete($endpoint) {

        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
        curl_setopt($ch, CURLOPT_CUSTOMREQUEST, "DELETE");

        $response = curl_exec($ch);

        curl_close($ch);
        $response_code = curl_getinfo($ch)['http_code'];

        $decoded_data = json_decode($response, true);

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
            return ['success' => true, 'message' => "", 'code' => $response_code];

        // Une panne ne répond pas en JSON : pas de texte, mais un échec quand même.
        return ['success' => false, 'code' => $response_code, 'description' => $decoded_data['description'] ?? null];
    }

    public function patch($endpoint, $data) {

        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
        curl_setopt($ch, CURLOPT_CUSTOMREQUEST, "PATCH");
        curl_setopt($ch, CURLOPT_HTTPHEADER, array_merge($headers, ['Content-Type: application/json']));

        $result = curl_exec($ch);

        $response_code = curl_getinfo($ch)['http_code'];
        $response['message'] = "";
        $response['inserted_id'] = -1;
        $response['success'] = false;
        $response['error'] = [];
        $response['code'] = $response_code;

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
        {
            $decoded_data = json_decode($result, true);
            $response['message'] = $decoded_data['message'] ?? null;
            $response['inserted_id'] = $decoded_data['inserted_id'] ?? null;
            $response['success'] = true;

        } else {
            $decoded_data = json_decode($result, true);
            $response['description'] = $decoded_data['description'] ?? null;
        }


        return $response;
    }

    public function put($endpoint, $data) {

        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
        curl_setopt($ch, CURLOPT_CUSTOMREQUEST, "PUT");
        curl_setopt($ch, CURLOPT_HTTPHEADER, array_merge($headers, ['Content-Type: application/json']));

        $result = curl_exec($ch);

        $response_code = curl_getinfo($ch)['http_code'];
        $response['message'] = "";
        $response['inserted_id'] = -1;
        $response['success'] = false;
        $response['error'] = [];
        $response['code'] = $response_code;

        if($response_code == 200 || $response_code == 201 || $response_code == 204)
        {
            $decoded_data = json_decode($result, true);
            $response['message'] = $decoded_data['message'] ?? null;
            $response['inserted_id'] = $decoded_data['inserted_id'] ?? null;
            $response['success'] = true;

        } else {
            $decoded_data = json_decode($result, true);
            $response['description'] = $decoded_data['description'] ?? null;
        }


        return $response;
    }

    public function postMultipart(string $endpoint, array $fields, array $files = [])
    {
        $url = $this->baseUrl . $endpoint;
        $headers = $this->getHeaders();

        // WAŻNE: nie ustawiaj Content-Type ręcznie na multipart.
        // cURL sam doda boundary.
        $headers = array_filter($headers, fn($h) => stripos($h, 'Content-Type:') !== 0);

        $payload = $fields;

        // pliki: ['photo' => $_FILES['photo']]
        foreach ($files as $fieldName => $fileArr) {
            if (!$fileArr) continue;

            $err = $fileArr['error'] ?? UPLOAD_ERR_NO_FILE;
            if ($err !== UPLOAD_ERR_OK) {
                // możesz też rzucić wyjątek albo zwrócić błąd
                continue;
            }

            $tmp = $fileArr['tmp_name'] ?? '';
            if (!$tmp || !is_file($tmp)) continue;

            $mime = $fileArr['type'] ?? 'application/octet-stream';
            $name = $fileArr['name'] ?? ('upload_' . time());

            $payload[$fieldName] = new \CURLFile($tmp, $mime, $name);
        }

        $ch = $this->initializeCurl($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

        $result = curl_exec($ch);

        $response_code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);

        $response = [
            'message' => null,
            'inserted_id' => null,
            'success' => false,
            'error' => [],
            'code' => $response_code,
            'description' => null,
        ];

        if ($result === false) {
            $response['description'] = 'cURL error: ' . curl_error($ch);
            curl_close($ch);
            return $response;
        }

        if ($response_code === 200 || $response_code === 201 || $response_code === 204) {
            $decoded_data = json_decode($result, true);
            $response['message'] = $decoded_data['message'] ?? null;
            $response['inserted_id'] = $decoded_data['inserted_id'] ?? null;
            $response['success'] = true;
        } else {
            $decoded_data = json_decode($result, true);
            $response['description'] = $decoded_data['description'] ?? $result;
        }

        curl_close($ch);
        return $response;
    }
}
