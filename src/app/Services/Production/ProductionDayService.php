<?php
namespace App\Kitchen\app\Services\Production;
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\core\Support\{GlobalRegistry,ShiftSession,ProductionSector};
class ProductionDayService
{
    public function __construct(private ProductionDayRepository $repository) {}
    public function screen(?string $date=null): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        // The API chooses the active day in the shop timezone and selected sector.
        // Ignore dates supplied by old pages or bookmarks.
        $result=$shop>0?$this->repository->sheet($shop,null,ProductionSector::current($shop)):[];$sheet=$result['data']??[];
        if(($sheet['opening_blocker']['reason']??null)==='previous_open'&&!empty($sheet['opening_blocker']['date'])){
            $result=$this->repository->sheet($shop,$sheet['opening_blocker']['date'],ProductionSector::current($shop));$sheet=$result['data']??[];
        }
        if(!empty($sheet['late_closing'])||($sheet['opening_blocker']['reason']??null)==='previous_open'){
            $sheet['can_prepare']=false;
            $sheet['default_view']='closing';
        }
        if(($result['success']??false)&&($sheet['status']??null)==='NOT_OPEN'&&($sheet['date']??null)===($sheet['today']??null)&&empty($sheet['opening_blocker'])){
            $plan=$this->plan();$model=$plan['data']??[];
            $ready=($plan['success']??false)&&($model['date']??null)===$sheet['date'];
            $sheet['production_plan_available']=$ready;
            $quantities=$ready?array_column($model['products'], 'quantity', 'id_product'):[];
            foreach($sheet['products'] as &$product)$product['planned_production_quantity']=$quantities[$product['id_product']]??0;
            unset($product);
        }
        if($result['success']??false)\App\Kitchen\core\Support\ShopClock::remember($shop,$sheet['today']??null);
        return ['available'=>(bool)($result['success']??false),'view'=>$sheet['default_view']??'opening','sheet'=>$sheet,
            'has_shift'=>isset($sheet['today']) && ShiftSession::current($shop,$sheet['today'])!==null,
            'api_error'=>$result['description']??null];
    }
    public function plan(int $offset=0): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        if($shop<1||$offset<0||$offset>2)return ['success'=>false,'code'=>422];
        try{
            $result=$this->repository->plan($shop,$offset,ProductionSector::current($shop));$data=$result['data']??null;
            if(($result['success']??false)&&is_array($data)&&($data['shop_id']??null)===$shop&&is_string($data['date']??null)&&is_array($data['products']??null))return $result;
            return ['success'=>false,'code'=>503];
        }catch(\Throwable){return ['success'=>false,'code'=>503];}
    }
    public function windows(string $date): array {if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date))return ['success'=>false,'code'=>422];return $this->repository->windows((int)(GlobalRegistry::get('user')['shop_id']??0),$date);}
    /**
     * Prix et ventes du jour pour l'étape « Stock actuel ».
     *
     * Deux routes existantes de l'API, rien de nouveau côté serveur :
     * le catalogue du magasin donne le prix de vente (portion_price_gross ;
     * suggested_sale_price n'est qu'un repli, beaucoup de fiches y portent
     * 1,00 en attente), les statistiques de production donnent les quantités
     * vendues dans la journée, calculées par l'API à partir des transactions.
     * Ces statistiques nomment le produit sans son id : on le retrouve par son
     * nom ou son nom de base dans le catalogue, et un nom porté par deux
     * produits est écarté plutôt que d'attribuer ses ventes au hasard.
     *
     * sold vaut null quand les ventes ne sont pas servies : « inconnu » et
     * « rien vendu » ne s'affichent pas pareil.
     */
    public function stockValues(string $date): array
    {
        if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date))return ['success'=>false,'code'=>422];
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        if($shop<1)return ['success'=>false,'code'=>422];
        try{$catalog=$this->repository->catalog($shop);}catch(\Throwable){$catalog=[];}
        $rows=$catalog['data']??null;
        if(is_array($rows)&&isset($rows['data'])&&is_array($rows['data']))$rows=$rows['data'];
        if(!($catalog['success']??false)||!is_array($rows)||!array_is_list($rows))return ['success'=>false,'code'=>503];
        $prices=[];$names=[];
        foreach($rows as $row){
            if(!is_array($row)||!is_numeric($row['id']??null))continue;
            $id=(int)$row['id'];$price=self::salePrice($row);
            if($price!==null)$prices[$id]=$price;
            foreach(array_unique(array_filter([self::nameKey($row['name']??null),self::nameKey($row['base_name']??null)])) as $name)
                $names[$name]=isset($names[$name])&&$names[$name]!==$id?0:$id;
        }
        $sold=null;
        try{
            $sales=$this->repository->sales($shop,$date);$data=$sales['data']??null;
            if(($sales['success']??false)&&is_array($data)&&is_array($data['products']??null)){
                $sold=[];
                foreach($data['products'] as $group)foreach((array)($group['categories']??[]) as $category)foreach((array)($category['products']??[]) as $line){
                    $id=$names[self::nameKey($line['product_name']??null)]??0;
                    $quantity=$line['full_product_equivalent']??$line['quantity']??null;
                    if($id>0&&is_numeric($quantity))$sold[$id]=round(($sold[$id]??0)+(float)$quantity,4);
                }
            }
        }catch(\Throwable){$sold=null;}
        $currency=defined('CURRENCY')&&is_string(CURRENCY)&&preg_match('/^[A-Z]{3}$/D',CURRENCY)?CURRENCY:'EUR';
        return ['success'=>true,'data'=>['date'=>$date,'currency'=>$currency,'prices'=>(object)$prices,'sold'=>$sold===null?null:(object)$sold]];
    }
    /**
     * Prix de vente TTC d'un produit du catalogue : portion_price_gross, sinon portion_price, sinon suggested_sale_price.
     * Le catalogue met 1.00 par défaut dans suggested_sale_price (298 produits sur 497 relevés) : cette valeur-là n'est pas un prix.
     */
    private static function salePrice(array $row): ?float
    {
        foreach(['portion_price_gross','portion_price','suggested_sale_price'] as $key){
            if(!is_numeric($row[$key]??null)||(float)$row[$key]<=0)continue;
            $price=round((float)$row[$key],2);
            if($key==='suggested_sale_price'&&$price===1.0)return null;
            return $price;
        }
        return null;
    }
    private static function nameKey(mixed $name): string
    {
        if(!is_string($name))return '';
        $name=class_exists(\Normalizer::class)?(\Normalizer::normalize($name,\Normalizer::FORM_C)?:$name):$name;
        return mb_strtolower(trim(preg_replace('/\s+/u',' ',$name)??''));
    }
    /**
     * Taille de fournée par produit, pour arrondir les propositions de recuisson du « Stock actuel ».
     *
     * Lue sur le catalogue de production déjà servi au module Production : aucune route API nouvelle.
     * Un produit sans taille déclarée (absente, nulle ou négative) n'est pas listé : la tablette
     * propose alors la quantité à l'unité. 503 quand le catalogue ne répond pas.
     */
    public function batches(): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        if($shop<1)return ['success'=>false,'code'=>422];
        try{$result=$this->repository->productionProducts($shop);}catch(\Throwable){$result=[];}
        $rows=$result['data']??null;
        if(is_array($rows)&&isset($rows['items'])&&is_array($rows['items']))$rows=$rows['items'];
        if(!($result['success']??false)||!is_array($rows)||!array_is_list($rows))return ['success'=>false,'code'=>503];
        $sizes=[];
        foreach($rows as $row){
            if(!is_array($row))continue;
            $model=new \App\Kitchen\app\Models\Production\ProductionProductModel($row);
            $id=$model->getIdProduct();
            if($id!==null&&$id>0&&$model->hasBatchSize())$sizes[$id]=round($model->getEffectiveBatchSize(),4);
        }
        return ['success'=>true,'data'=>['sizes'=>(object)$sizes]];
    }
    public function sectors(): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        $result=$shop>0?$this->repository->sectors($shop):[];
        return ['success'=>(bool)($result['success']??false),'items'=>$result['data']['items']??[],'selected'=>ProductionSector::current($shop)];
    }
    public function selectSector(mixed $sector): array
    {
        if($sector!==null && (!is_int($sector)||$sector<1))return ['success'=>false,'code'=>422];
        $catalog=$this->sectors();
        if(!$catalog['success'])return ['success'=>false,'code'=>503];
        if($sector!==null && !in_array($sector,array_map('intval',array_column($catalog['items'],'id')),true))return ['success'=>false,'code'=>422];
        ProductionSector::save((int)GlobalRegistry::get('user')['shop_id'],$sector,$sector===null?null:array_column($catalog['items'],'name','id')[$sector]);
        return ['success'=>true,'selected'=>$sector];
    }
    public function uploadPhoto(array $input): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);$shift=$shop>0?ShiftSession::current($shop):null;
        if($shift===null)return ['success'=>false,'code'=>403,'description'=>'KITCHEN_SHIFT_REQUIRED'];
        $result=$this->repository->command($shop,'photos',$input);if($result['success']??false)ShiftSession::touch($shift);return $result;
    }
    public function command(string $operation,array $input): array
    {
        $shop=(int)(GlobalRegistry::get('user')['shop_id']??0);
        $shift=$shop>0?ShiftSession::current($shop):null;
        if ($shift===null) return ['success'=>false,'code'=>403,'description'=>'KITCHEN_SHIFT_REQUIRED'];
        if (!in_array($operation,['open','adjust','close','prepare','prepare_add','close_draft','count','stock_count'],true)) return ['success'=>false,'code'=>422];
        if(in_array($operation,['prepare','prepare_add'],true)){
            $screen=$this->screen();
            if(!$screen['available'])return ['success'=>false,'code'=>503,'description'=>'KITCHEN_DAY_UNAVAILABLE'];
            if(!empty($screen['sheet']['late_closing'])||($screen['sheet']['opening_blocker']['reason']??null)==='previous_open')return ['success'=>false,'code'=>409,'description'=>'KITCHEN_DAY_PREVIOUS_OPEN'];
        }
        $result=$this->repository->command($shop,$operation,$input);
        if ($result['success']??false) ShiftSession::touch($shift);
        return $result;
    }
}
