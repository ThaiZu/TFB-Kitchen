<?php
namespace App\Kitchen\app\Repositories\Material;
use App\Kitchen\core\Http\ApiClient;

class DeliveryRepository
{
    public function __construct(private ApiClient $api) {}
    public function recent(int $shop): array { return $this->api->get("/shops/{$shop}/kitchen-deliveries"); }
    public function detail(int $shop,int $order): array { return $this->api->get("/shops/{$shop}/kitchen-deliveries/{$order}"); }
    public function receive(int $shop,int $order,array $payload): array
    {
        // PHP decodes a JSON map with consecutive numeric keys (e.g. "0") as a list.
        // Keep the line keys on the wire when forwarding a grouped receipt.
        if (isset($payload['action'])) {
            foreach (['quantities','damaged','pallet_notes'] as $map) {
                if (isset($payload[$map])) $payload[$map]=(object)$payload[$map];
            }
        }
        return $this->api->post("/shops/{$shop}/kitchen-deliveries/{$order}/receive",$payload);
    }
}
