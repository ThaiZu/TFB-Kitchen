<?php
namespace App\Kitchen\app\Repositories\Production;
use App\Kitchen\core\Http\ApiClient;
class ProductionDayRepository
{
    public function __construct(private ApiClient $apiClient) {}
    public function sheet(int $shop,?string $date,?int $sector=null): array
    { return $this->apiClient->get('/shops/'.$shop.'/production-day'.'?'.http_build_query(array_filter(['date'=>$date,'sector_id'=>$sector],fn($v)=>$v!==null))); }
    public function plan(int $shop,int $offset=0,?int $sector=null): array
    {return $this->apiClient->get('/shops/'.$shop.'/production-plan?'.http_build_query(array_filter(['offset'=>$offset,'sector_id'=>$sector],fn($value)=>$value!==null)));}
    public function windows(int $shop,string $date): array {return $this->apiClient->get('/shops/'.$shop.'/production-day/windows?'.http_build_query(['date'=>$date]));}
    public function sectors(int $shop): array {return $this->apiClient->get('/shops/'.$shop.'/production-day/sectors');}
    /** Catalogue du magasin (swagger : GET /shops/{id}/products/available) : prix de vente par produit. */
    public function catalog(int $shop): array {return $this->apiClient->get('/shops/'.$shop.'/products/available');}
    /** Ventes d'une journée par produit, tirées des transactions (swagger : GET /shops/{id}/statistics/production-planning). */
    public function sales(int $shop,string $date): array {return $this->apiClient->get('/shops/'.$shop.'/statistics/production-planning?'.http_build_query(['date_from'=>$date,'date_to'=>$date]));}
    /** Catalogue de production (route déjà lue par le module Production) : la taille de fournée de chaque produit. */
    public function productionProducts(int $shop): array {return $this->apiClient->get('/shops/'.$shop.'/production/products');}
    public function command(int $shop,string $operation,array $input): array
    { return $this->apiClient->post('/shops/'.$shop.'/production-day/'.$operation,$input); }
}
